
import express from "express";

const app = express();

const PORT = process.env.PORT || 3000;

app.use(express.json());

// Welcome endpoint
app.get("/", (_req, res) => {
  res.status(200).json({
    message: "Welcome to TableTurn API",
    status: "running"
  });
});

// Health check endpoint
app.get("/health", (_req, res) => {
  res.status(200).json({
    status: "ok",
    service: "tableturn"
  });
});

app.listen(PORT, () => {
  console.log(`TableTurn server running on port ${PORT}`);
});
