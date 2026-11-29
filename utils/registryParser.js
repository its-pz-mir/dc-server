const { GoogleGenAI } = require('@google/genai');
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

/**
 * Step 1 Utility: Parses an uploaded registry document/image.
 * Returns structured location keywords and extracted land sizes.
 */
async function parseRegistryDocumentWithAI(fileBuffer, mimeType) {
  try {
    const prompt = `
      You are an expert legal document and e-Stamp registry reader for Punjab, Pakistan.
      Analyze this uploaded registry / stamp paper document.

      Tasks:
      1. Check if this is a readable property registry / stamp paper.
      2. Extract the exact neighborhood / area / road name in Lahore (e.g., "Islampura", "Sant Nagar", "Sabzazar Block H").
      3. Extract land dimensions (Kanal, Marla, Sq.Ft).
      4. Determine property classification ("Residential" or "Commercial").
      5. Try to find the lowest-level location keywords (e.g., "Town", "Area Name" , "Road Name", "Mohalla") for search purposes and try to find the location keywords below city and below towns and also below circles if possible.

      Return JSON ONLY:
      {
        "is_valid_registry": true/false,
        "message": "Reason if unreadable or invalid",
        "parsed_registry": {
          "location_query": "extracted area text",
          "search_keywords": ["Keyword1", "Keyword2"],
          "kanal": 0,
          "marla": 5,
          "sqft": 0,
          "classification": "Residential"
        }
      }
    `;

    const filePart = {
      inlineData: {
        data: fileBuffer.toString("base64"),
        mimeType: mimeType
      }
    };

    const response = await ai.models.generateContent({
      model: 'gemini-3.5-flash',
      contents: [prompt, filePart],
      config: { responseMimeType: 'application/json' }
    });

    return JSON.parse(response.text);
  } catch (error) {
    console.error("Registry AI Parser Error:", error.message);
    throw new Error("Failed to parse registry document with AI.");
  }
}

module.exports = { parseRegistryDocumentWithAI };