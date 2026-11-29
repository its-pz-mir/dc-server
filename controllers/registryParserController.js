const { GoogleGenAI } = require('@google/genai');
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

exports.parseRegistryLocationOnly = async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({
                status: "NO_FILE_PROVIDED",
                message: "No registry file uploaded. Please attach a valid PDF or image."
            });
        }

        const { buffer, mimetype } = req.file;

        const prompt = `
You are an expert OCR and document-analysis system for property registry documents, Punjab, Pakistan, especially Lahore.

Analyze the uploaded image or PDF. The document may contain Urdu, English, printed text, handwritten text, security-print text, stamps, barcodes, or QR codes.

Your task is to identify whether the document contains reliable evidence of a Pakistani property transaction or property registry.

DOCUMENT TYPES TO HANDLE
The uploaded document may be one of these formats:

1. Latest Punjab e-stamp format:
   - Contains fields such as:
     Seller
     Purchaser
     Agent
     Stamp Duty Paid By
     Issue Date
     Paid Through Challan
     Land DC Rate
     Structure DC Rate
     Amount in Words
     Land Area & Classification
     Covered Area
     DC Location
   - This format has priority when extracting property location, land area, classification, and covered area.

2. E-stamp or registry format with incomplete details:
   - May contain a DC Location but may not show land area, covered area, or classification.
   - If a valid DC Location is present, extract the location even if other fields are missing.

3. Registry draft or printed registry text:
   - The registry text may be printed below the e-stamp or on another page.
   - It may be written in Urdu, English, or both.
   - It may contain wording such as:
     "property situated at",
     "مقام جائیداد",
     "واقع",
     "موضع",
     "تحصیل",
     "ضلع",
     or equivalent wording.
   - If the e-stamp does not contain a usable DC Location, read the registry text and extract the property address from this description.

IMPORTANT LOCATION RULES
1. The main purpose is to identify the exact property location, not merely the city, district, or tehsil.

2. If a usable "DC Location" field exists on the e-stamp, use it as the primary source. Do not prefer the registry paragraph over a valid DC Location on the e-stamp.

3. DC Location may contain several location levels separated by:
   - slash (/)
   - vertical bar (|)
   - comma
   - dash
   - parentheses
   - Urdu punctuation
   - repeated names

4. From the DC Location, identify the LOWEST-LEVEL, MOST-SPECIFIC PROPERTY LOCATION.
   Interpret "lowest" as the smallest and most specific locality or road, not the geographically lowest place.

5. Prefer the following order:
   - Exact road, street, block, phase, colony, housing scheme, village, or local settlement
   - Then a smaller locality or town
   - Then union council, tehsil, city, or district only if no more specific location exists

6. Do not return:
   - Punjab
   - Lahore
   - a district
   - a tehsil
   - a town
   - or a general locality
   when a more specific road, street, block, colony, village, or housing area is available.

7. If the DC Location contains a road name, the road name is normally the most specific keyword.

8. If no road exists, select the most specific locality or colony name.

9. Ignore repeated parenthetical city or district names when they are only explanatory duplicates.

10. Example:
    DC Location:
    "Lahore | Ravi Town | Shahdara | Qaiser Town (Shahdara) | Shahdara"

    The correct location keyword is:
    "Qaiser Town"

11. Return exactly ONE location keyword in the search_keywords array. Never return multiple keywords.

12. Correct minor OCR errors, spelling mistakes, Urdu-to-English transliteration errors, and inconsistent spacing when the intended location is clear.

13. If the address is written in Urdu, translate or transliterate it into a clear English search term while preserving the actual place name.

STAMP PRIORITY RULES
1. A latest or detailed e-stamp containing DC Location, Land Area & Classification, or Covered Area is useful evidence.

2. An old stamp paper may contain only:
   - stamp value,
   - seller or purchaser details,
   - signatures,
   - serial numbers,
   - or security text.
   Do not expect the old stamp paper to contain the property location.

3. If the stamp paper contains only its monetary value and no property-location information, do not mark the document invalid if a registry draft or printed registry text below it contains a property address.

4. If the stamp paper is not an old value-only stamp and contains a DC Location, prioritize the DC Location.

5. If no usable DC Location exists, read the registry description and locate the text describing where the property is situated.

PROPERTY DETAILS
Extract the following when clearly visible:
- land area
- property classification, such as Residential or Commercial
- covered area
- DC location
- seller and purchaser names, only when clearly readable

Do not invent missing values. Use null for a missing field.

VALIDITY RULES
Set "is_valid_registry" to true when at least one of the following exists:
- a recognizable Punjab e-stamp connected to a property transaction,
- a recognizable registry document,
- a registry draft containing property transaction details,
- a detailed e-stamp with property-related fields,
- an old value-only stamp attached to a readable property registry or registry draft.

Set "is_valid_registry" to false when:
- the document is not related to a property transaction or registry,
- the document is only an unrelated receipt, identity document, or blank page,
- the document contains only an old stamp value and no readable registry or property-location information,
- the document is too blurry or incomplete to establish that it is a registry/property transaction document.

ADDRESS READABILITY RULES
Set "address_found" to true only when a usable property location is extracted from:
- the DC Location field, or
- the registry draft or printed registry description.

Set "address_found" to false when:
- the location text is missing,
- the location is too blurry,
- the text is smudged or cut off,
- only Lahore, Punjab, district, or tehsil is visible without a more usable property location,
- the apparent location cannot be read confidently.

If "address_found" is false, set "search_keywords" to [].

OUTPUT RULES
Return valid JSON only.
Do not return Markdown.
Do not add explanations outside the JSON.
Use double quotes for all JSON keys and string values.
Return exactly one item in "search_keywords" when a specific location is found.

Return this exact JSON structure:

{
  "is_valid_registry": true,
  "address_found": true,
  "location_query": "the most specific extracted property location",
  "search_keywords": ["only one most specific location keyword"],
  "land_area": "extracted land area or null",
  "classification": "Residential, Commercial, or null",
  "covered_area": "extracted covered area or null",
  "dc_location": "complete DC Location text or null",
  "message": "short reason describing the evidence used"
}

If the document is invalid or unreadable, return:

{
  "is_valid_registry": false,
  "address_found": false,
  "location_query": "",
  "search_keywords": [],
  "land_area": null,
  "classification": null,
  "covered_area": null,
  "dc_location": null,
  "message": "Clear reason why the document is invalid, incomplete, or unreadable"
}
`;

        const filePart = {
            inlineData: {
                data: buffer.toString("base64"),
                mimeType: mimetype
            }
        };

        // Call Gemini Model with 3.5 Flash-Lite
        const response = await ai.models.generateContent({
            model: 'gemini-3.5-flash-lite',
            contents: [prompt, filePart],
            config: { responseMimeType: 'application/json' }
        });

        if (!response || !response.text) {
            throw new Error("Empty response received from AI model.");
        }

        // Parse AI JSON response safely
        let result;
        try {
            result = JSON.parse(response.text);
        } catch (jsonErr) {
            console.error("AI Response JSON Parse Error:", response.text);
            return res.status(502).json({
                status: "AI_RESPONSE_PARSING_FAILED",
                message: "The AI model returned an unformatted response. Please try scanning again."
            });
        }

        // 1. Document is not a valid registry
        if (!result.is_valid_registry) {
            return res.status(422).json({
                status: "INVALID_REGISTRY_DOCUMENT",
                message: result.message || "Uploaded document is not a valid property registry or stamp paper."
            });
        }

        // 2. Document is a registry, but text is blurry or address missing (Mapped to location_query from your prompt)
        if (!result.address_found || !result.location_query) {
            return res.status(422).json({
                status: "ADDRESS_NOT_VISIBLE",
                message: result.message || "Property address is blurry or not clearly visible in this registry document."
            });
        }

        // 3. Success: Location and keywords successfully extracted
        return res.json({
            status: "SUCCESS",
            extracted_location: result.location_query.trim(),
            search_keywords: result.search_keywords || []
        });

    } catch (error) {
        console.error("Registry Parser Critical Error:", error.message || error);

        // Explicitly handle 503 High Demand / Rate Limits
        if (
            error.message.includes('503') ||
            error.message.includes('high demand') ||
            error.message.includes('UNAVAILABLE') ||
            error.message.includes('429')
        ) {
            return res.status(503).json({
                status: "AI_TEMPORARILY_UNAVAILABLE",
                message: "⚠️ AI service is currently experiencing high demand. Please try again in a few moments."
            });
        }

        // Handle File Size / Multer errors if any slip through
        if (error.code === 'LIMIT_FILE_SIZE') {
            return res.status(400).json({
                status: "FILE_TOO_LARGE",
                message: "The uploaded file exceeds the 10MB limit. Please upload a smaller file."
            });
        }

        // Fallback Server Error
        return res.status(500).json({
            status: "PARSING_ERROR",
            message: "Failed to parse registry document due to an unexpected server error. Please try manual input."
        });
    }
};