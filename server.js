// server.js
const express = require("express");
const path = require("path");
const sqlite3 = require("sqlite3").verbose();
const multer = require("multer");
const fs = require("fs");

const app = express();
const PORT = 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

const uploadDir = path.join(__dirname, "public", "uploads");
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, uploadDir);
  },
  filename: function (req, file, cb) {
    const safeName = file.originalname.replace(/\s+/g, "_");
    const uniqueName = Date.now() + "-" + safeName;
    cb(null, uniqueName);
  },
});
const upload = multer({ storage });

const db = new sqlite3.Database("./budget.sqlite", (err) => {
  if (err) console.error("DB error:", err);
  else console.log("DB connected");
});

db.run(
  `
  CREATE TABLE IF NOT EXISTS expenses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    amount REAL NOT NULL,
    type TEXT NOT NULL,
    category TEXT NOT NULL,
    comments TEXT,
    image_path TEXT,
    return_date TEXT,
    entry_date TEXT,
    entry_time TEXT,
    entry_day TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )
`,
  () => {
    console.log("DB schema ready");
    ensureColumns();
  }
);

function ensureColumns() {
  db.all(`PRAGMA table_info(expenses)`, [], (err, cols) => {
    if (err) {
      console.error("PRAGMA error:", err);
      return;
    }

    const existing = new Set(cols.map((c) => c.name));

    const need = [
      { name: "type", sql: `ALTER TABLE expenses ADD COLUMN type TEXT NOT NULL DEFAULT 'expense'` },
      { name: "category", sql: `ALTER TABLE expenses ADD COLUMN category TEXT NOT NULL DEFAULT 'Other'` },
      { name: "comments", sql: `ALTER TABLE expenses ADD COLUMN comments TEXT` },
      { name: "image_path", sql: `ALTER TABLE expenses ADD COLUMN image_path TEXT` },
      { name: "return_date", sql: `ALTER TABLE expenses ADD COLUMN return_date TEXT` },
      { name: "entry_date", sql: `ALTER TABLE expenses ADD COLUMN entry_date TEXT` },
      { name: "entry_time", sql: `ALTER TABLE expenses ADD COLUMN entry_time TEXT` },
      { name: "entry_day", sql: `ALTER TABLE expenses ADD COLUMN entry_day TEXT` },
      { name: "created_at", sql: `ALTER TABLE expenses ADD COLUMN created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP` },
    ];

    need.forEach((c) => {
      if (!existing.has(c.name)) {
        db.run(c.sql, (e) => {
          if (e) console.error("Column add error:", c.name, e);
          else console.log("Column added:", c.name);
        });
      }
    });
  });
}

function getDayName(yyyyMmDd) {
  const d = new Date(yyyyMmDd + "T00:00:00");
  if (Number.isNaN(d.getTime())) return "";
  const names = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  return names[d.getDay()];
}

app.post("/api/expenses", upload.single("image"), (req, res) => {
  try {
    const { amount, type, category, comments, returnDate, entryDate, entryTime } = req.body;

    if (!amount || Number(amount) <= 0) {
      return res.status(400).json({ success: false, error: "Invalid amount" });
    }

    const entry_day = entryDate ? getDayName(entryDate) : "";
    const image_path = req.file ? `/uploads/${req.file.filename}` : null;
    const created_at = new Date().toISOString();

    db.run(
      `INSERT INTO expenses 
       (amount, type, category, comments, image_path, return_date, entry_date, entry_time, entry_day, created_at) 
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        Number(amount),
        type || "expense",
        category || "Other",
        comments || "",
        image_path,
        returnDate || "",
        entryDate || "",
        entryTime || "",
        entry_day || "",
        created_at,
      ],
      function (err) {
        if (err) {
          console.error("Insert error:", err);
          return res.status(500).json({ success: false, error: "DB insert failed" });
        }
        res.json({ success: true, id: this.lastID });
      }
    );
  } catch (error) {
    console.error("POST error:", error);
    res.status(500).json({ success: false, error: "Server error" });
  }
});

app.get("/api/expenses", (req, res) => {
  db.all("SELECT * FROM expenses ORDER BY id DESC", [], (err, rows) => {
    if (err) {
      console.error("GET error:", err);
      return res.status(500).json({ success: false, error: "DB read failed" });
    }
    res.json(rows);
  });
});

app.delete("/api/expenses/:id", (req, res) => {
  const id = Number(req.params.id);

  if (!Number.isInteger(id)) {
    return res.status(400).json({ success: false, error: "Invalid id" });
  }

  db.get("SELECT image_path FROM expenses WHERE id = ?", [id], (err, row) => {
    if (err) {
      console.error("SELECT for delete error:", err);
      return res.status(500).json({ success: false, error: "Delete lookup failed" });
    }

    if (row && row.image_path) {
      const rel = row.image_path.replace(/^\//, "");
      const fullPath = path.join(__dirname, "public", rel);
      if (fs.existsSync(fullPath)) {
        try {
          fs.unlinkSync(fullPath);
        } catch (e) {
          console.error("Image unlink error:", e);
        }
      }
    }

    db.run("DELETE FROM expenses WHERE id = ?", [id], function (e) {
      if (e) {
        console.error("DELETE error:", e);
        return res.status(500).json({ success: false, error: "Delete failed" });
      }
      res.json({ success: true });
    });
  });
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});