const express = require('express');
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const { convertJsonFileToXml } = require('./index');

const app = express();
const PORT = 3000;

// Create directories
const INPUT_DIR = path.join(__dirname, 'input');
const DOWNLOAD_DIR = path.join(__dirname, 'download');

if (!fs.existsSync(INPUT_DIR)) fs.mkdirSync(INPUT_DIR, { recursive: true });
if (!fs.existsSync(DOWNLOAD_DIR)) fs.mkdirSync(DOWNLOAD_DIR, { recursive: true });

// Multer configuration
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const userId = req.body.userId;
    if (!userId) return cb(new Error('userId is required'));
    
    const userInputDir = path.join(INPUT_DIR, userId);
    if (!fs.existsSync(userInputDir)) fs.mkdirSync(userInputDir, { recursive: true });
    cb(null, userInputDir);
  },
  filename: (req, file, cb) => {
    cb(null, file.originalname);
  }
});

const upload = multer({ 
  storage,
  fileFilter: (req, file, cb) => {
    if (file.mimetype === 'application/json' || file.originalname.endsWith('.json')) {
      cb(null, true);
    } else {
      cb(new Error('Only JSON files are allowed'));
    }
  }
});

// JSON to XML conversion endpoint
app.post('/jsontoxml', upload.single('jsonFile'), (req, res) => {
  try {
    const { userId } = req.body;
    if (!userId) return res.status(400).json({ error: 'userId is required' });
    if (!req.file) return res.status(400).json({ error: 'JSON file is required' });

    const inputPath = req.file.path;
    
    // Validate JSON
    try {
      const content = fs.readFileSync(inputPath, 'utf8');
      JSON.parse(content);
    } catch (err) {
      fs.unlinkSync(inputPath);
      fs.rmdirSync(path.dirname(inputPath), { recursive: true });
      return res.status(400).json({ error: 'Invalid JSON file' });
    }

    // Create user download directory
    const userDownloadDir = path.join(DOWNLOAD_DIR, userId);
    if (!fs.existsSync(userDownloadDir)) fs.mkdirSync(userDownloadDir, { recursive: true });

    // Convert to XML
    const xmlFileName = path.basename(inputPath, '.json') + '.xml';
    const xmlPath = path.join(userDownloadDir, xmlFileName);
    
    convertJsonFileToXml(inputPath, { outputPath: xmlPath });

    // Cleanup input file and directory
    fs.unlinkSync(inputPath);
    fs.rmdirSync(path.dirname(inputPath), { recursive: true });

    const downloadLink = `/download/${userId}/${xmlFileName}`;
    res.json({ downloadLink, message: 'Conversion successful' });

  } catch (error) {
    res.status(500).json({ error: 'Conversion failed: ' + error.message });
  }
});

// Download endpoint
app.get('/download/:userId/:fileName', (req, res) => {
  const { userId, fileName } = req.params;
  const filePath = path.join(DOWNLOAD_DIR, userId, fileName);

  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'File not found' });
  }

  res.download(filePath, fileName, (err) => {
    if (!err) {
      // Cleanup after download
      fs.unlinkSync(filePath);
      const userDir = path.dirname(filePath);
      if (fs.readdirSync(userDir).length === 0) {
        fs.rmdirSync(userDir);
      }
    }
  });
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});