const router = require('express').Router();
const { getRecommendations } = require('../services/recommendation');

// GET /api/recommendations?days=30&review=14&service=0.95
router.get('/', async (req, res) => {
  const result = await getRecommendations({
    windowDays: Math.min(Math.max(Number(req.query.days) || 30, 7), 365),
    reviewDays: Math.min(Math.max(Number(req.query.review) || 14, 1), 90),
    serviceLevel: Number(req.query.service) || 0.95,
  });
  res.json(result);
});

module.exports = router;
