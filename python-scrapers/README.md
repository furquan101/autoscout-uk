# Python Image Scrapers

This directory contains Python scripts for scraping car images from the web.

## Scripts

### car_image_scraper_v2.py
Web scraper that fetches high-quality car images from Unsplash.

**Features:**
- Searches for car images using Unsplash
- Validates image quality (minimum 800x600px)
- Converts images to JPEG format
- Saves metadata with each image

**Usage:**
```bash
python car_image_scraper_v2.py
```

### car_image_loader.py
Utility class for loading and managing the car image dataset.

**Features:**
- O(1) lookups with hash map indexing
- Load all car metadata
- Get cars by brand, name, or filename
- Image quality statistics

**Usage:**
```python
from car_image_loader import CarImageDataset

dataset = CarImageDataset(images_dir="../scraped_images")
cars = dataset.load_all()
car = dataset.get_by_name("Toyota Yaris")
```

### car_list_1000.py
Generates a comprehensive list of 1000+ car models.

**Brands Covered:**
- 59 major car brands
- Popular models from each brand
- Year variants (2020-2024)
- Trim levels (GT, Sport, RS, etc.)
- EV/Hybrid variants

**Usage:**
```python
from car_list_1000 import generate_car_list

cars = generate_car_list()
print(f"Total cars: {len(cars)}")
```

## Requirements

```bash
pip install -r requirements.txt
```

## Dataset

All scraped images are stored in the `../scraped_images/` directory:
- **557 high-quality car images**
- JPEG format with accompanying JSON metadata
- Minimum resolution: 800x600px
- 100% coverage of top UK cars

## Integration

These scripts were used to create the initial car image dataset. The scraped images are now integrated into the main application and served via the backend API.
