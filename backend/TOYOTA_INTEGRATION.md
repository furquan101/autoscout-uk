# Toyota Official Data Integration

## Overview

AutoScout now integrates with Toyota's official vehicle data to provide accurate specs, pricing, and features for Toyota models.

### Features

- ✅ Official MSRP pricing (US market, converted to UK)
- ✅ MPG ratings (City/Highway/Combined)
- ✅ Horsepower and torque specifications
- ✅ Seating capacity
- ✅ Standard features and equipment
- ✅ Official Toyota images
- ✅ Trim-level specifications

## Supported Toyota Models

### Sedans
- Camry
- Corolla
- Avalon
- Prius
- Mirai

### SUVs & Crossovers
- RAV4
- Highlander
- 4Runner
- Sequoia
- Land Cruiser
- Venza
- Crown

### Trucks
- Tacoma
- Tundra

### Hybrids & Electric
- bZ4X
- Prius Prime
- RAV4 Prime

### Sports & Performance
- GR86
- Supra
- GR Corolla

## API Endpoints

### 1. Get Toyota Vehicle Data

```http
GET /api/toyota/:model?year=2024
```

**Parameters:**
- `model` (required): Toyota model name (e.g., "Camry", "RAV4")
- `year` (optional): Model year (defaults to current year)

**Response:**
```json
{
  "success": true,
  "data": {
    "model": "camry",
    "year": 2024,
    "seriesCode": "7045",
    "msrp": {
      "min": 26420,
      "max": 36000
    },
    "specs": {
      "mpg": {
        "city": 28,
        "highway": 39,
        "combined": 32
      },
      "horsepower": 203,
      "seating": 5
    },
    "features": [
      "Toyota Safety Sense 3.0",
      "Apple CarPlay & Android Auto",
      "8-inch Touchscreen"
    ],
    "images": {
      "exterior": ["https://..."],
      "interior": ["https://..."]
    },
    "trims": [
      {
        "name": "LE",
        "msrp": 26420,
        "features": [...]
      }
    ]
  },
  "source": "Toyota Official"
}
```

**Example:**
```bash
curl http://localhost:3001/api/toyota/camry?year=2024
```

### 2. Enrich Car Report with Toyota Data

```http
POST /api/enrich-toyota
Content-Type: application/json
```

**Request Body:**
```json
{
  "makeModel": "Toyota Camry",
  "year": 2024,
  "keyStats": {
    "mpg": "Unknown",
    "horsepower": "Unknown"
  }
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "makeModel": "Toyota Camry",
    "year": 2024,
    "keyStats": {
      "mpg": "32 MPG",
      "horsepower": "203 HP"
    },
    "priceRange": "£20,872 - £28,440",
    "officialData": {
      "source": "Toyota Official",
      "model": "camry",
      "year": 2024,
      "msrp": {...},
      "specs": {...}
    }
  },
  "enriched": true
}
```

## Frontend Integration

### TypeScript Service

Add to `services/toyotaService.ts`:

```typescript
const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:3001';

export const fetchToyotaData = async (model: string, year?: number) => {
  const url = `${BACKEND_URL}/api/toyota/${encodeURIComponent(model)}${year ? `?year=${year}` : ''}`;
  
  const response = await fetch(url);
  
  if (!response.ok) {
    throw new Error('Toyota data not available');
  }
  
  const data = await response.json();
  return data.data;
};

export const enrichWithToyota = async (carData: any) => {
  const response = await fetch(`${BACKEND_URL}/api/enrich-toyota`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(carData)
  });
  
  if (!response.ok) {
    return carData; // Return original if enrichment fails
  }
  
  const result = await response.json();
  return result.data;
};
```

### Usage in Components

```typescript
// In CarPage.tsx
import { enrichWithToyota } from '../services/toyotaService';

const CarPage = () => {
  const [carData, setCarData] = useState(null);
  
  useEffect(() => {
    const loadCarData = async () => {
      // Get base car data
      const baseData = await fetchCarDetails(carName);
      
      // Enrich with Toyota official data
      const enrichedData = await enrichWithToyota(baseData);
      
      setCarData(enrichedData);
    };
    
    loadCarData();
  }, [carName]);
  
  return (
    <div>
      {carData?.officialData && (
        <div className="official-badge">
          ✓ Official Toyota Data
        </div>
      )}
      {/* Rest of component */}
    </div>
  );
};
```

## How It Works

### Data Flow

```
1. Frontend requests Toyota Camry data
   ↓
2. Backend checks if "Camry" is in supported models
   ↓
3. Backend fetches data from Toyota
   - First tries: Toyota's vehicle data API
   - Fallback: Web scraping toyota.com
   ↓
4. Backend normalizes and structures data
   ↓
5. Frontend receives official Toyota specs
```

### Data Sources

#### Primary: Toyota API
- Endpoint: `https://www.toyota.com/service/tcom/cs/globalnav/v1/vehicledata/`
- Provides: Model lineup, pricing, basic specs
- Rate limits: Generous for personal use

#### Fallback: Web Scraping
- Target: `https://www.toyota.com/{model}/`
- Extracts: MSRP, MPG, HP, features
- Used when API is unavailable

## Implementation Notes

### Model Normalization

The service automatically handles:
- Case insensitivity ("CAMRY" → "camry")
- "Toyota" prefix removal ("Toyota Camry" → "camry")
- Year suffix removal ("Camry 2024" → "camry")

### UK Market Conversion

- US MSRP × 0.79 = UK price estimate
- Example: $26,420 → £20,872

### Caching

Toyota data is cached in your existing car report cache:
- Duration: 7 days
- Key: `car_report_toyota_{model}`
- Reduces API calls

## Error Handling

```javascript
try {
  const toyotaData = await getToyotaVehicleData('camry');
  // Use data
} catch (error) {
  // Falls back to generic data
  console.warn('Toyota data unavailable:', error.message);
}
```

The integration is designed to **fail gracefully** - if Toyota data isn't available, your app continues working with existing data sources.

## Testing

### Test Toyota API

```bash
# Test specific model
curl http://localhost:3001/api/toyota/camry

# Test with year
curl http://localhost:3001/api/toyota/rav4?year=2024

# Test non-Toyota model (should 404)
curl http://localhost:3001/api/toyota/fiesta
```

### Test Enrichment

```bash
curl -X POST http://localhost:3001/api/enrich-toyota \
  -H "Content-Type: application/json" \
  -d '{
    "makeModel": "Toyota Corolla",
    "year": 2024
  }'
```

## Monitoring

### Check Logs

```bash
# Backend logs show Toyota integration activity
[Toyota Integration] Getting data for: camry
[Toyota API] Fetching vehicle data for camry
[Toyota Scraper] Fetching https://www.toyota.com/camry/
[Toyota Scraper] Successfully scraped camry data
```

### Success Rate

Monitor these metrics:
- API success rate (target: >80%)
- Scraper success rate (target: >90%)
- Overall data availability (target: >95%)

## Extending to Other Manufacturers

To add Honda, Ford, etc., follow this pattern:

```javascript
// services/hondaDataService.js
export const getHondaVehicleData = async (model) => {
  // Similar structure to Toyota service
};

// Then in server.js
app.get('/api/honda/:model', apiLimiter, async (req, res, next) => {
  // Similar to Toyota endpoint
});
```

## Limitations

1. **US Market Focus**: Data is from Toyota.com (US)
2. **Model Coverage**: Only current/recent models (2020+)
3. **No UK-Specific Data**: Prices converted from US MSRP
4. **Rate Limits**: Respect Toyota's API usage policies
5. **No Historical Data**: Limited to current model years

## Future Enhancements

- [ ] Add Toyota UK API integration
- [ ] Support for discontinued models
- [ ] Real-time inventory data
- [ ] Dealer pricing integration
- [ ] Warranty information
- [ ] Service schedules
- [ ] Recall information

## License & Legal

- Toyota name/logo are trademarks of Toyota Motor Corporation
- This integration uses publicly available data
- For educational/research purposes
- Not affiliated with Toyota Motor Corporation

---

**Ready to use!** The Toyota integration is live and ready to enhance your car data with official specifications.
