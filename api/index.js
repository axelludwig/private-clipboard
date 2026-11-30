const express = require("express");
const axios = require("axios");
const mariadb = require("mariadb");
const path = require("path");
const fs = require("fs");
const http = require("http");
const socketIo = require("socket.io");
const fileUpload = require("express-fileupload");

const app = express();
const server = http.createServer(app);
const io = socketIo(server);

const apiport = 8000;
const port = 8001;

const mime = require('mime-types')
const cors = require('cors');

const API = require('./apiAuth');

app.use(express.json());
io.origins("*:*");
app.use(cors({
  origin: '*'
}));

app.post('/api/register', (req, res) => {
  //create a new with "user:Username"
  let username = req.body.username;
  let user = API.createUser(username, req);
  res.status(201).send({ data: user });
});

app.use(express.json()); //Notice express.json middleware
app.use(fileUpload());

const pool = mariadb.createPool({
  host: 'localhost',
  port: 3306,
  user: "root",
  password: "q47#YA",
  database: "private_clipboard",
  connectionLimit: 100,
});

io.on("connection", (socket) => {
  console.log("client connected");
  socket.on("test", () => {
    console.log("sockets ok");
    socket.emit("test2", "");
  });
  socket.on("update", () => {
    console.log("update");
    // socket.emit("test2", "");
  });
  socket.on("disconnect", () => console.log("disconnected" + "\n"));
});

app.use(function (req, res, next) {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Methods", "GET, PUT, POST, DELETE");
  res.header("Access-Control-Allow-Headers", "Origin, X-Requested-With, Content-Type, Accept, Authorization");
  next();
});

// GET /clips?access=public|private&limit=50&offset=0
app.get("/clips", API.authenticateKey, async (req, res) => {
  const access = typeof req.query.access === 'string' ? req.query.access : undefined;
  const limit = Number.isFinite(+req.query.limit) ? Math.max(0, +req.query.limit) : undefined;
  const offset = Number.isFinite(+req.query.offset) ? Math.max(0, +req.query.offset) : undefined;

  let sql = "SELECT `id`, `content`, `imagesrc`, `time`, `private` FROM `Clips`";
  const params = [];

  if (access === "private") {
    sql += " WHERE `private` = ?";
    params.push(1);
  } else if (access === "public") {
    sql += " WHERE `private` = ?";
    params.push(0);
  }

  sql += " ORDER BY `time` DESC";

  if (typeof limit === 'number') {
    sql += " LIMIT ?";
    params.push(limit);
    if (typeof offset === 'number') {
      sql += " OFFSET ?";
      params.push(offset);
    }
  }

  let conn;
  try {
    conn = await pool.getConnection();
    const rows = await conn.query(sql, params);
    res.json(rows); // renvoie tout ou filtré selon access
  } catch (e) {
    console.error(e);
    res.status(500).send("DB error");
  } finally {
    if (conn) conn.release();
  }
});


app.delete("/clips", API.authenticateKey, function (req, res) {

  if (!req.body.id) {
    console.log("no id");
    res.status(500).send('no id')
    return;
  }

  console.log(req.body);
  var query = "DELETE FROM Clips WHERE id = " + req.body.id + " ;";
  pool
    .getConnection()
    .then((conn) => {
      conn.query(query).then((row) => {
        res.json(row);
        console.log(row);
        conn.release();
      });
    })
    .catch((err) => {
      console.log("not connected");
      console.log(err);
    });
});

app.post("/clips", API.authenticateKey, function (req, res) {
  var query =
    "INSERT INTO Clips(content, time, private, imagesrc)" +
    "values('" +
    req.body.content +
    "'  , CURRENT_TIMESTAMP ," +
    req.body.private +
    " ,'" +
    req.body.imagesrc +
    "')";
  pool
    .getConnection()
    .then((conn) => {
      conn.query(query).then((row) => {
        console.log(row.insertId);
        res.json({ id: row.insertId });
        conn.release();
      });
    })
    .catch((err) => {
      console.log("not connected");
      console.log(err);
    });
});

app.get("/", (req, res) => {
  console.log("ok");
  res.send("server ok");
});

app.get("/images/:id", function (req, res) {
  var fullpath = path.join(__dirname, "\\images\\", req.params.id);
  try {
    if (fs.existsSync(fullpath)) {
      res.set({ 'Content-Type': mime.lookup(fullpath) });
      res.sendFile(fullpath);
    }
  } catch { }
});

app.post("/image", function (req, res) {
  if (!req.files) return res.status(500).send({ msg: "file is not found" });
  var file = req.files.image;

  file.name = file.name.replace(/ /g, '_');
  file.mv(__dirname + "/images/" + file.name, function (err) {
    if (err) {
      console.log(err);
      return res.status(500).send({ msg: err + "Error occured" });
    }
    console.log("file " + file.name + " downloaded");
    return res.send("file " + file.name + " uploaded");
  });
});

io.listen(port);
console.log("sockets listening on port ", port);

app.listen(apiport);
console.log("listening on port", apiport);
