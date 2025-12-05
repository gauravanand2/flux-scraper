# MongoDB Queries for Flux Scraper

Useful queries for viewing and analyzing scraped data in MongoDB Atlas or MongoDB Compass.

## Connect to Your Database

```
Database: flux
Collection: trending_categories
```

## Basic Queries

### View All Categories (Latest Scrape)
```javascript
db.trending_categories.find().sort({ captured_at: -1 }).limit(20)
```

### Count Total Documents
```javascript
db.trending_categories.countDocuments()
```

### View Most Recent Scrape Session
```javascript
// Get the latest timestamp
const latest = db.trending_categories.findOne({}, { sort: { captured_at: -1 } })
const latestTime = latest.captured_at

// Get all from that scrape
db.trending_categories.find({
  captured_at: latestTime
}).sort({ rank: 1 })
```

## Analysis Queries

### Top 10 Categories (Latest)
```javascript
db.trending_categories.find()
  .sort({ captured_at: -1, rank: 1 })
  .limit(10)
```

### Categories by Rank Change
```javascript
// Biggest gainers
db.trending_categories.find({
  rank_change: { $regex: /^\+/ }
})
.sort({ captured_at: -1 })

// Biggest losers
db.trending_categories.find({
  rank_change: { $regex: /^-/ }
})
.sort({ captured_at: -1 })
```

### Track Category Over Time
```javascript
db.trending_categories.find({
  category_name: "Beauty & Personal Care"
})
.sort({ captured_at: -1 })
.limit(30)
```

### Scrapes by Date
```javascript
// Today's scrapes
db.trending_categories.find({
  captured_at: {
    $gte: new Date(new Date().setHours(0, 0, 0, 0))
  }
}).sort({ captured_at: -1 })
```

### Group by Country
```javascript
db.trending_categories.aggregate([
  {
    $group: {
      _id: "$country",
      count: { $sum: 1 },
      latest_scrape: { $max: "$captured_at" }
    }
  }
])
```

## Data Cleaning

### Delete Test Data
```javascript
db.trending_categories.deleteMany({
  "metadata.test": true
})
```

### Delete Old Scrapes (Older than 30 days)
```javascript
const thirtyDaysAgo = new Date()
thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30)

db.trending_categories.deleteMany({
  captured_at: { $lt: thirtyDaysAgo }
})
```

### Delete Duplicate Scrapes
```javascript
// Keep only the latest scrape per day
db.trending_categories.aggregate([
  {
    $sort: { captured_at: -1 }
  },
  {
    $group: {
      _id: {
        category: "$category_name",
        date: { $dateToString: { format: "%Y-%m-%d", date: "$captured_at" } }
      },
      doc: { $first: "$$ROOT" }
    }
  },
  {
    $replaceRoot: { newRoot: "$doc" }
  },
  {
    $out: "trending_categories_clean"
  }
])

// Then rename collections
db.trending_categories.drop()
db.trending_categories_clean.renameCollection("trending_categories")
```

## Performance & Indexing

### View Existing Indexes
```javascript
db.trending_categories.getIndexes()
```

### Check Index Usage
```javascript
db.trending_categories.find({
  country: "US",
  time_period: "7d"
}).sort({ captured_at: -1 }).explain("executionStats")
```

## Export Data

### Export to JSON (Use mongosh)
```bash
mongoexport --uri="mongodb+srv://autowarm:PASSWORD@tool.n0lmedf.mongodb.net/flux" \
  --collection=trending_categories \
  --out=categories_export.json
```

### Export Latest Scrape
```javascript
// In mongosh
const latest = db.trending_categories.findOne({}, { sort: { captured_at: -1 } })
const latestCategories = db.trending_categories.find({
  captured_at: latest.captured_at
}).toArray()

print(JSON.stringify(latestCategories, null, 2))
```

## Analytics Queries

### Average Rank by Category
```javascript
db.trending_categories.aggregate([
  {
    $group: {
      _id: "$category_name",
      avg_rank: { $avg: "$rank" },
      scrape_count: { $sum: 1 },
      first_seen: { $min: "$captured_at" },
      last_seen: { $max: "$captured_at" }
    }
  },
  {
    $sort: { avg_rank: 1 }
  }
])
```

### Trending Up (Improving Rank Over Time)
```javascript
db.trending_categories.aggregate([
  {
    $sort: { category_name: 1, captured_at: 1 }
  },
  {
    $group: {
      _id: "$category_name",
      ranks: { $push: "$rank" },
      dates: { $push: "$captured_at" }
    }
  },
  {
    $project: {
      category: "$_id",
      first_rank: { $arrayElemAt: ["$ranks", 0] },
      last_rank: { $arrayElemAt: ["$ranks", -1] },
      improvement: {
        $subtract: [
          { $arrayElemAt: ["$ranks", 0] },
          { $arrayElemAt: ["$ranks", -1] }
        ]
      }
    }
  },
  {
    $match: { improvement: { $gt: 0 } }
  },
  {
    $sort: { improvement: -1 }
  }
])
```

### Daily Scrape Summary
```javascript
db.trending_categories.aggregate([
  {
    $group: {
      _id: {
        $dateToString: { format: "%Y-%m-%d", date: "$captured_at" }
      },
      categories_scraped: { $sum: 1 },
      unique_categories: { $addToSet: "$category_name" }
    }
  },
  {
    $project: {
      date: "$_id",
      total_records: "$categories_scraped",
      unique_count: { $size: "$unique_categories" }
    }
  },
  {
    $sort: { date: -1 }
  }
])
```

## Validation Queries

### Find Records Missing Required Fields
```javascript
// Missing category_name
db.trending_categories.find({
  category_name: { $exists: false }
})

// Missing rank
db.trending_categories.find({
  rank: { $exists: false }
})
```

### Find Invalid Ranks
```javascript
db.trending_categories.find({
  $or: [
    { rank: { $lt: 1 } },
    { rank: { $type: "string" } }
  ]
})
```

## Quick Stats Dashboard

```javascript
// Run all at once for dashboard
print("=== Flux Scraper Stats ===\n")

print("Total Categories:", db.trending_categories.countDocuments())

const latest = db.trending_categories.findOne({}, { sort: { captured_at: -1 } })
print("Latest Scrape:", latest.captured_at)

const uniqueCategories = db.trending_categories.distinct("category_name")
print("Unique Categories:", uniqueCategories.length)

const countries = db.trending_categories.distinct("country")
print("Countries:", countries.join(", "))

print("\n=== Recent Scrapes ===")
db.trending_categories.aggregate([
  {
    $group: {
      _id: "$captured_at",
      count: { $sum: 1 }
    }
  },
  { $sort: { _id: -1 } },
  { $limit: 5 }
]).forEach(doc => {
  print(`${doc._id.toISOString()}: ${doc.count} categories`)
})
```

## Pro Tips

1. **Use MongoDB Compass** for visual queries and data exploration
2. **Create indexes** before running aggregation queries on large datasets
3. **Use `.explain()` to optimize slow queries
4. **Export data regularly** for backup and analysis
5. **Monitor collection size** - set up retention policies for old data

## Connection String

```
mongodb+srv://autowarm:DzkbyE*%23mb-JW7-@tool.n0lmedf.mongodb.net/flux
```

**Note:** Password contains special characters `*` and `#` which are URL-encoded as `%2A` and `%23`.
