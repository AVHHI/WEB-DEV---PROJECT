const { Document, Reminder, Notification } = require('../models');
const { asyncHandler } = require('../utils/helpers');
const { shape, POPULATE } = require('./documentController');

exports.stats = asyncHandler(async (req, res) => {
  const userId = req.user._id; // ObjectId -> safe to use directly in $match
  const now = new Date();
  const in30 = new Date(now.getTime() + 30 * 864e5);
  const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 5, 1);

  const [agg] = await Document.aggregate([
    { $match: { userId } },
    {
      $facet: {
        totals: [{ $group: { _id: null, count: { $sum: 1 }, size: { $sum: '$fileSize' }, favourites: { $sum: { $cond: ['$isFavourite', 1, 0] } } } }],
        byType: [{ $group: { _id: '$fileType', count: { $sum: 1 }, size: { $sum: '$fileSize' } } }, { $sort: { count: -1 } }],
        byOcr: [{ $group: { _id: '$ocrStatus', count: { $sum: 1 } } }],
        byCategory: [
          { $group: { _id: '$categoryId', count: { $sum: 1 } } },
          { $lookup: { from: 'categories', localField: '_id', foreignField: '_id', as: 'cat' } },
          { $project: { count: 1, name: { $ifNull: [{ $arrayElemAt: ['$cat.name', 0] }, 'Uncategorised'] }, color: { $ifNull: [{ $arrayElemAt: ['$cat.color', 0] }, '#64748b'] } } },
          { $sort: { count: -1 } }, { $limit: 8 },
        ],
        byMonth: [
          { $match: { createdAt: { $gte: sixMonthsAgo } } },
          { $group: { _id: { y: { $year: '$createdAt' }, m: { $month: '$createdAt' } }, count: { $sum: 1 } } },
          { $sort: { '_id.y': 1, '_id.m': 1 } },
        ],
        expiring: [{ $match: { expiryDate: { $ne: null, $lte: in30 } } }, { $count: 'count' }],
      },
    },
  ]);

  const [recent, expiringDocs, upcomingReminders, unread] = await Promise.all([
    Document.find({ userId }).select('-extractedText').sort({ createdAt: -1 }).limit(6).populate(POPULATE),
    Document.find({ userId, expiryDate: { $ne: null, $lte: in30 } }).select('originalName expiryDate').sort({ expiryDate: 1 }).limit(6).lean(),
    Reminder.countDocuments({ userId, notified: false }),
    Notification.countDocuments({ userId, read: false }),
  ]);

  // fill the last 6 months so the chart has no gaps
  const months = [];
  for (let i = 5; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const hit = agg.byMonth.find((x) => x._id.y === d.getFullYear() && x._id.m === d.getMonth() + 1);
    months.push({ label: d.toLocaleString('en', { month: 'short' }), count: hit ? hit.count : 0 });
  }
  const t = agg.totals[0] || { count: 0, size: 0, favourites: 0 };
  res.json({
    totals: { documents: t.count, storageBytes: t.size, favourites: t.favourites, expiringSoon: agg.expiring[0] ? agg.expiring[0].count : 0, upcomingReminders, unreadNotifications: unread },
    byType: agg.byType, byOcr: agg.byOcr, byCategory: agg.byCategory, byMonth: months,
    recent: recent.map(shape), expiringDocs,
  });
});
