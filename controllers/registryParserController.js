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
      You are an expert legal document and e-Stamp registry reader for Lahore, Punjab, Pakistan.
      
      Analyze this uploaded image / document.

      Tasks:
      1. Check if this document is a genuine property transaction, stamp paper, or registry document. If NOT, set "is_valid_registry": false.
      2. If in the attached document the stamp is given then check the Land area and classification (Residential or Commercial) and covered area and also the line of DC location where you can find the accurate result so if stamp paper is available in the given document then prioritize the gobip stamp paper area.
      3. If there is no stamp paper with the usefull details defined upper then read the draft of registry and get the results and if there is spelling mistake or is in urdu then correct it and get the results and if there is no stamp paper and no draft of registry then set "is_valid_registry": false.
      4. If the document is blurry, unreadable, smudged, or missing location text, set "address_found": false.

      Return JSON ONLY in this exact format:
      {
        "is_valid_registry": true/false,
        "address_found": true/false,
        "location_query": "extracted area text",
        "search_keywords": ["Keyword1", "Keyword2"],
        "message": "Reason if invalid or unreadable"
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