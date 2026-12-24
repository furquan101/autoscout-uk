# Scraped Car Images Dataset

This directory contains 557 high-quality car images scraped from the web to complement the AutoScout car analysis platform.

## Dataset Overview

- **Total Images**: 557 car models
- **Image Quality**: Minimum 800x600 pixels (average ~1200x800)
- **Format**: JPEG with JSON metadata
- **Coverage**: 100% of top 30 UK popular cars
- **Success Rate**: 81.1% (557/687 attempted)
- **Total Size**: ~325MB

## Directory Structure

```
scraped_images/
├── car_name.jpg          # High-quality car image
├── car_name.json         # Metadata (source URL, dimensions, etc.)
```

Each image has an accompanying JSON file with:
```json
{
  "car": "Car Model Name",
  "source_url": "https://...",
  "dimensions": "1920x1080",
  "filename": "car_model.jpg"
}
```

## Integration with AutoScout

These scraped images can be used as fallback images when:
1. API image services (Pexels, Unsplash) are unavailable
2. Rate limits are reached
3. Specific car models aren't found via API

### Usage Example

```python
from car_image_loader import CarImageDataset

# Initialize dataset
dataset = CarImageDataset(images_dir="scraped_images")

# Get image for a car
car = dataset.get_by_name("Ford Fiesta")
if car:
    img = dataset.get_image(car)
    img.show()
```

## Available Cars

### Top UK Cars Included (100% coverage)
- Ford Fiesta, Volkswagen Golf, Vauxhall Corsa
- Nissan Qashqai, Ford Focus, Mini Hatch
- Mercedes C-Class, BMW 3 Series, Audi A3
- Volkswagen Polo, Nissan Juke, Vauxhall Astra
- Peugeot 208, Renault Clio, Skoda Octavia
- Hyundai Tucson, Kia Sportage, Toyota Corolla
- Volkswagen Tiguan, Mercedes A-Class
- And 537 more models...

### Brands Covered

**Premium German**: Mercedes (24 models), BMW (29 models), Audi (28 models), Porsche (8 models)
**British**: Vauxhall, Mini, Land Rover, Range Rover, Jaguar
**Japanese**: Toyota, Nissan, Honda, Mazda, Lexus, Mitsubishi
**Korean**: Hyundai, Kia
**French**: Peugeot, Renault, Citroen
**American**: Ford, Chevrolet, Tesla
**Luxury**: Bentley, Aston Martin, Rolls-Royce, McLaren, Ferrari, Lamborghini
**Chinese**: BYD

## Scraping Details

The images were collected using `car_image_scraper_v2.py` with:
- **Multiple Sources**: Bing, DuckDuckGo, Unsplash
- **Quality Validation**: Minimum resolution requirements
- **Format Conversion**: Automatic RGBA → RGB conversion
- **Rate Limiting**: Politeness delays to avoid blocking
- **Metadata Preservation**: Source tracking for all images

### Re-scraping or Updating

To scrape additional cars or update existing ones:

```bash
# Install dependencies
pip install -r requirements.txt

# Edit car_list_1000.py to add/modify cars
# Then run the scraper
python3 car_image_scraper_v2.py
```

## Using the Dataset Loader

The `car_image_loader.py` utility provides easy access to the dataset:

```python
from car_image_loader import CarImageDataset

dataset = CarImageDataset(images_dir="scraped_images")

# Load all cars
cars = dataset.load_all()
print(f"Loaded {len(cars)} cars")

# Search by brand
bmws = dataset.get_by_brand("bmw")
print(f"Found {len(bmws)} BMW models")

# Get random cars
random_cars = dataset.get_random(5)

# Get dataset statistics
stats = dataset.stats()
print(f"Total: {stats['total_cars']}")
print(f"Brands: {stats['total_brands']}")
print(f"Size: {stats['total_size_mb']:.1f} MB")
```

## License & Attribution

**IMPORTANT**: These images are sourced from public websites and should be used responsibly:

✓ **Allowed**:
- Educational and research purposes
- Training machine learning models (non-commercial)
- Portfolio and demonstration projects
- Personal use within AutoScout application

✗ **Not Allowed**:
- Commercial redistribution
- Claiming ownership of images
- Violating source website terms of service

Always check the source URL in the metadata and obtain proper licenses for commercial use beyond the scope of the AutoScout application.

## Integration TODO

Potential integrations with the main AutoScout app:

1. **Fallback Image Service**: Use scraped images when API services fail
2. **Offline Mode**: Serve images locally instead of fetching from APIs
3. **Performance**: Pre-cache images for top 30 cars for instant loading
4. **Image Gallery**: Show multiple scraped images per car model
5. **Admin Panel**: UI to manage scraped images and trigger new scrapes

## Scripts

- `car_image_scraper_v2.py` - Main scraper with multi-source support
- `car_image_loader.py` - Dataset loader and utilities
- `car_list_1000.py` - Comprehensive list of 687 car models
- `requirements.txt` - Python dependencies for scraper

## Statistics

```
Total cars attempted: 687
Successfully scraped: 557
Failed: 130
Success rate: 81.1%

Top UK cars (30): 100% ✓
Premium brands: Excellent coverage
Exotic/rare cars: Mixed coverage
```

## Support

For issues with the scraped images dataset:
1. Check `car_image_loader.py` documentation
2. Review scraper logs
3. Re-run scraper for missing cars
4. Open an issue with specific car models

---

Last updated: January 2026
Scraped using: Car Image Scraper v2
