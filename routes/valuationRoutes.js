const express = require('express');
const multer = require('multer');
const router = express.Router();

const parseController = require('../controllers/parseController');
const searchController = require('../controllers/searchController');
const calculationController = require('../controllers/calculationController');
const pdfController = require('../controllers/pdfController');
const registryParserController = require('../controllers/registryParserController');

const upload = multer({ limits: { fileSize: 10 * 1024 * 1024 } }); // 10MB limit

// AI Address Parsing (Text Input Clean Up)
router.get('/parse-address', parseController.parseAndValidateAddress);

// Registry OCR Location Parser (Isolated File Upload)
router.post(
  '/parse-registry', 
  upload.single('registry_doc'), 
  registryParserController.parseRegistryLocationOnly
);

// DB Search Engine (Same controller executes for both Text & Registry Extracted Query)
router.get('/search', searchController.searchProperties);

// Calculation & PDF Streams
router.post('/calculate', calculationController.calculateValuation);
router.post('/download-pdf', pdfController.generateRegistryPdf);

module.exports = router;