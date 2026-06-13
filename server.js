const express = require("express");
const mongoose = require("mongoose");
const multer = require("multer");
const cors = require("cors");
const path = require("path");
const fs = require("fs");
require("dotenv").config();

const Video = require("./models/Video");

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve uploaded videos statically
app.use("/uploads", express.static("uploads"));

// Ensure uploads folder exists
if (!fs.existsSync("uploads")) {
    fs.mkdirSync("uploads");
}

// ============ MULTER CONFIGURATION (File Upload) ============
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, "uploads/");
    },
    filename: (req, file, cb) => {
        const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
        const ext = path.extname(file.originalname);
        cb(null, file.fieldname + "-" + uniqueSuffix + ext);
    }
});

const fileFilter = (req, file, cb) => {
    const allowedTypes = ["video/mp4", "video/webm", "video/ogg", "video/quicktime"];
    if (allowedTypes.includes(file.mimetype)) {
        cb(null, true);
    } else {
        cb(new Error("Only video files are allowed!"), false);
    }
};

const upload = multer({
    storage: storage,
    fileFilter: fileFilter,
    limits: { fileSize: 500 * 1024 * 1024 } // 500MB limit
});

// ============ MONGODB CONNECTION ============
mongoose.connect("mongodb://localhost:27017/mini_project-2")
    .then(() => console.log("✅ MongoDB Connected Successfully"))
    .catch((err) => console.log("❌ MongoDB Connection Error:", err));

// ============ API ROUTES ============

// Home Route
app.get("/", (req, res) => {
    res.send("🎬 Video Player API is Running!");
});

// ============ VIDEO UPLOAD API ============
app.post("/api/upload", upload.single("video"), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ error: "No video file uploaded" });
        }

        const video = new Video({
            title: req.body.title || req.file.originalname,
            filename: req.file.filename,
            filePath: `/uploads/${req.file.filename}`,
            fileSize: req.file.size,
            mimeType: req.file.mimetype,
            description: req.body.description || ""
        });

        await video.save();
        
        res.status(201).json({
            success: true,
            message: "Video uploaded successfully",
            video: video
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// ============ GET ALL VIDEOS ============
app.get("/api/videos", async (req, res) => {
    try {
        const videos = await Video.find().sort({ createdAt: -1 });
        res.json({
            success: true,
            count: videos.length,
            videos: videos
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// ============ GET SINGLE VIDEO ============
app.get("/api/videos/:id", async (req, res) => {
    try {
        const video = await Video.findById(req.params.id);
        if (!video) {
            return res.status(404).json({ error: "Video not found" });
        }
        
        // Increment view count
        video.views += 1;
        await video.save();
        
        res.json({
            success: true,
            video: video
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// ============ STREAM VIDEO (For playback) ============
app.get("/api/stream/:filename", (req, res) => {
    const filename = req.params.filename;
    const filePath = path.join(__dirname, "uploads", filename);
    
    // Check if file exists
    if (!fs.existsSync(filePath)) {
        return res.status(404).json({ error: "Video not found" });
    }
    
    const stat = fs.statSync(filePath);
    const fileSize = stat.size;
    const range = req.headers.range;
    
    if (range) {
        // Handle range requests (for seeking in video)
        const parts = range.replace(/bytes=/, "").split("-");
        const start = parseInt(parts[0], 10);
        const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
        const chunksize = (end - start) + 1;
        const file = fs.createReadStream(filePath, { start, end });
        const head = {
            "Content-Range": `bytes ${start}-${end}/${fileSize}`,
            "Accept-Ranges": "bytes",
            "Content-Length": chunksize,
            "Content-Type": "video/mp4",
        };
        res.writeHead(206, head);
        file.pipe(res);
    } else {
        const head = {
            "Content-Length": fileSize,
            "Content-Type": "video/mp4",
        };
        res.writeHead(200, head);
        fs.createReadStream(filePath).pipe(res);
    }
});

// ============ LIKE VIDEO ============
app.put("/api/videos/:id/like", async (req, res) => {
    try {
        const video = await Video.findById(req.params.id);
        if (!video) {
            return res.status(404).json({ error: "Video not found" });
        }
        
        video.likes += 1;
        await video.save();
        
        res.json({
            success: true,
            likes: video.likes
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// ============ UPDATE VIDEO DETAILS ============
app.put("/api/videos/:id", async (req, res) => {
    try {
        const { title, description } = req.body;
        const video = await Video.findByIdAndUpdate(
            req.params.id,
            { title, description },
            { new: true }
        );
        
        if (!video) {
            return res.status(404).json({ error: "Video not found" });
        }
        
        res.json({
            success: true,
            video: video
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// ============ DELETE VIDEO ============
app.delete("/api/videos/:id", async (req, res) => {
    try {
        const video = await Video.findById(req.params.id);
        if (!video) {
            return res.status(404).json({ error: "Video not found" });
        }
        
        // Delete file from uploads folder
        const filePath = path.join(__dirname, "uploads", video.filename);
        if (fs.existsSync(filePath)) {
            fs.unlinkSync(filePath);
        }
        
        // Delete from database
        await Video.findByIdAndDelete(req.params.id);
        
        res.json({
            success: true,
            message: "Video deleted successfully"
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Start Server
app.listen(PORT, () => {
    console.log(`🚀 Server Running on http://localhost:${PORT}`);
});