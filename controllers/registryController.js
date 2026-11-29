const { parseRegistryDocumentWithAI } = require('../utils/registryParser');
const { getPropertyModel } = require('../models/propertyModel');

exports.processRegistryValuation = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: "Please upload a registry document image or PDF." });
    }

    const { buffer, mimetype } = req.file;

    // STEP 1: Call Registry AI Parser Service
    const aiParsedResult = await parseRegistryDocumentWithAI(buffer, mimetype);

    if (!aiParsedResult.is_valid_registry || !aiParsedResult.parsed_registry?.location_query) {
      return res.json({
        status: "INVALID_REGISTRY",
        message: aiParsedResult.message || "Could not recognize a valid property location from this document."
      });
    }

    const extractedData = aiParsedResult.parsed_registry;
    const classification = extractedData.classification || "Residential";
    const keywords = extractedData.search_keywords || [extractedData.location_query];

    // STEP 2: Feed Extracted AI Keywords into your Existing Rate Engine
    const PropertyModel = getPropertyModel(classification);
    let candidateMap = new Map();

    for (const kw of keywords) {
      if (!kw || kw.length < 2) continue;
      const regex = new RegExp(kw.trim(), 'i');

      const matchingRows = await PropertyModel.find({
        $or: [
          { location_road: regex },
          { property_area: regex },
          { revenue_circle: regex }
        ]
      }).lean();

      for (const row of matchingRows) {
        const rowId = row._id.toString();
        let keywordScore = 0;

        if (row.location_road && regex.test(row.location_road)) keywordScore += 100;
        if (row.property_area && regex.test(row.property_area)) keywordScore += 80;
        if (row.revenue_circle && regex.test(row.revenue_circle)) keywordScore += 30;

        if (!candidateMap.has(rowId)) {
          candidateMap.set(rowId, { record: row, totalScore: keywordScore, matchedKeywords: [kw] });
        } else {
          const existing = candidateMap.get(rowId);
          existing.totalScore += (keywordScore + 50);
          if (!existing.matchedKeywords.includes(kw)) existing.matchedKeywords.push(kw);
        }
      }
    }

    const scoredResults = Array.from(candidateMap.values());

    if (scoredResults.length === 0) {
      return res.json({
        status: "REGISTRY_AREA_NOT_FOUND",
        extracted_data: extractedData,
        message: `Registry analyzed for "${extractedData.location_query}", but no e-Stamp record was found in database.`
      });
    }

    // Sort by score
    scoredResults.sort((a, b) => b.totalScore - a.totalScore);
    const topMatch = scoredResults[0].record;

    // STEP 3: Auto-Calculate Valuation using extracted land size
    const totalMarla = (parseFloat(extractedData.kanal || 0) * 20) + 
                       parseFloat(extractedData.marla || 0) + 
                       (parseFloat(extractedData.sqft || 0) / 225);
    
    const ratePerMarla = topMatch.rate_per_unit || 0;
    const calculatedLandValue = Math.round(totalMarla * ratePerMarla);

    return res.json({
      status: "SUCCESS",
      source: "REGISTRY_PARSER",
      extracted_data: extractedData,
      matched_location: {
        id: topMatch._id,
        tehsil: topMatch.tehsil,
        town: topMatch.town,
        revenue_circle: topMatch.revenue_circle,
        property_area: topMatch.property_area,
        location_road: topMatch.location_road,
        rate_per_marla: ratePerMarla,
        construction_rate_sqft: topMatch.construction_rate_sqft || 0
      },
      auto_calculation: {
        total_marla: totalMarla.toFixed(2),
        total_land_value: calculatedLandValue
      }
    });

  } catch (error) {
    console.error("Registry Controller Error:", error);
    res.status(500).json({ error: error.message || "Failed to process registry valuation." });
  }
};