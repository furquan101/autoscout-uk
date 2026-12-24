#!/usr/bin/env python3
"""
Enhanced Car Image Scraper - Uses multiple methods to fetch high-quality car images
Requirements: pip install requests beautifulsoup4 pillow selenium webdriver-manager
"""

import requests
import os
import time
import json
from pathlib import Path
from urllib.parse import quote_plus
from typing import List, Dict
from io import BytesIO

from bs4 import BeautifulSoup
from PIL import Image
from selenium import webdriver
from selenium.webdriver.chrome.service import Service
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC
from webdriver_manager.chrome import ChromeDriverManager

# Import car list
try:
    from car_list_1000 import generate_car_list
    UK_TOP_CARS = generate_car_list()
except ImportError:
    UK_TOP_CARS = ["Ford Fiesta", "Volkswagen Golf", "BMW 3 Series"]

class CarImageScraperV2:
    def __init__(self, output_dir: str = "car_images", min_width: int = 800, min_height: int = 600):
        """
        Initialize the enhanced car image scraper.
        """
        self.output_dir = Path(output_dir)
        self.output_dir.mkdir(exist_ok=True)
        self.min_width = min_width
        self.min_height = min_height
        self.session = requests.Session()
        self.session.headers.update({
            'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36'
        })
        self.driver = None

    def setup_driver(self):
        """Setup Selenium WebDriver."""
        if self.driver is None:
            chrome_options = Options()
            chrome_options.add_argument('--headless=new')
            chrome_options.add_argument('--no-sandbox')
            chrome_options.add_argument('--disable-dev-shm-usage')
            chrome_options.add_argument('--disable-gpu')
            chrome_options.add_argument('--window-size=1920,1080')
            chrome_options.add_argument('--disable-blink-features=AutomationControlled')
            chrome_options.add_experimental_option("excludeSwitches", ["enable-automation"])
            chrome_options.add_experimental_option('useAutomationExtension', False)
            chrome_options.add_argument('user-agent=Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36')

            service = Service(ChromeDriverManager().install())
            self.driver = webdriver.Chrome(service=service, options=chrome_options)

            # Execute CDP command to hide automation
            self.driver.execute_cdp_cmd('Network.setUserAgentOverride', {
                "userAgent": 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36'
            })
            self.driver.execute_script("Object.defineProperty(navigator, 'webdriver', {get: () => undefined})")

        return self.driver

    def search_bing_images(self, query: str, num_images: int = 3) -> List[str]:
        """Search Bing Images (more lenient than Google)."""
        image_urls = []

        try:
            driver = self.setup_driver()
            search_url = f"https://www.bing.com/images/search?q={quote_plus(query + ' car')}&qft=+filterui:imagesize-large"

            driver.get(search_url)
            time.sleep(3)

            # Scroll to load images
            driver.execute_script("window.scrollTo(0, 800);")
            time.sleep(2)

            # Find image thumbnails
            images = driver.find_elements(By.CSS_SELECTOR, "a.iusc")

            for img in images[:num_images * 2]:
                try:
                    m_attr = img.get_attribute("m")
                    if m_attr:
                        m_json = json.loads(m_attr)
                        image_url = m_json.get("murl")
                        if image_url and image_url.startswith('http'):
                            image_urls.append(image_url)
                            if len(image_urls) >= num_images:
                                break
                except Exception:
                    continue

        except Exception as e:
            print(f"Bing search error: {e}")

        return image_urls

    def search_duckduckgo_images(self, query: str, num_images: int = 3) -> List[str]:
        """Search DuckDuckGo Images (no rate limiting)."""
        image_urls = []

        try:
            # DuckDuckGo image search API-like endpoint
            search_url = "https://duckduckgo.com/"
            params = {"q": query + " car", "iax": "images", "ia": "images"}

            response = self.session.get(search_url, params=params, timeout=10)

            # Get vqd token
            soup = BeautifulSoup(response.text, 'html.parser')
            scripts = soup.find_all('script')
            vqd = None

            for script in scripts:
                if 'vqd' in script.text:
                    # Extract vqd value
                    import re
                    match = re.search(r'vqd="([^"]+)"', script.text)
                    if match:
                        vqd = match.group(1)
                        break

            if vqd:
                # Make API request for images
                api_url = "https://duckduckgo.com/i.js"
                api_params = {
                    "l": "us-en",
                    "o": "json",
                    "q": query + " car",
                    "vqd": vqd,
                    "f": ",,,",
                    "p": "1"
                }

                api_response = self.session.get(api_url, params=api_params, timeout=10)
                if api_response.status_code == 200:
                    data = api_response.json()
                    results = data.get("results", [])

                    for result in results[:num_images]:
                        img_url = result.get("image")
                        if img_url and img_url.startswith('http'):
                            image_urls.append(img_url)

        except Exception as e:
            print(f"DuckDuckGo search error: {e}")

        return image_urls

    def search_unsplash_web(self, query: str, num_images: int = 2) -> List[str]:
        """Scrape Unsplash website (no API key needed for web scraping)."""
        image_urls = []

        try:
            search_url = f"https://unsplash.com/s/photos/{quote_plus(query + ' car')}"
            response = self.session.get(search_url, timeout=10)

            soup = BeautifulSoup(response.text, 'html.parser')
            img_tags = soup.find_all('img', {'srcset': True})

            for img in img_tags[:num_images * 2]:
                srcset = img.get('srcset', '')
                # Parse srcset to get highest resolution
                if 'images.unsplash.com' in srcset:
                    urls = [url.strip().split()[0] for url in srcset.split(',')]
                    if urls:
                        image_urls.append(urls[-1])  # Get largest image
                        if len(image_urls) >= num_images:
                            break

        except Exception as e:
            print(f"Unsplash scrape error: {e}")

        return image_urls

    def validate_and_download_image(self, url: str) -> bytes:
        """Download and validate image."""
        try:
            response = self.session.get(url, timeout=15, stream=True)
            response.raise_for_status()

            # Read image content
            content = response.content

            # Validate image
            img = Image.open(BytesIO(content))
            width, height = img.size

            if width >= self.min_width and height >= self.min_height:
                return content

        except Exception:
            pass

        return None

    def download_car_image(self, car_name: str, image_urls: List[str]) -> bool:
        """Try to download valid image from list of URLs."""
        for idx, url in enumerate(image_urls):
            content = self.validate_and_download_image(url)

            if content:
                try:
                    # Save image
                    safe_name = "".join(c for c in car_name if c.isalnum() or c in (' ', '-', '_')).strip()
                    safe_name = safe_name.replace(' ', '_').lower()
                    filename = f"{safe_name}.jpg"
                    filepath = self.output_dir / filename

                    # Convert to JPEG
                    img = Image.open(BytesIO(content))
                    if img.mode in ('RGBA', 'LA', 'P'):
                        background = Image.new('RGB', img.size, (255, 255, 255))
                        if img.mode == 'P':
                            img = img.convert('RGBA')
                        background.paste(img, mask=img.split()[-1] if img.mode == 'RGBA' else None)
                        img = background

                    img.save(filepath, 'JPEG', quality=90, optimize=True)

                    # Save metadata
                    metadata = {
                        "car": car_name,
                        "source_url": url,
                        "dimensions": f"{img.width}x{img.height}",
                        "filename": filename
                    }

                    with open(filepath.with_suffix('.json'), 'w') as f:
                        json.dump(metadata, f, indent=2)

                    return True

                except Exception:
                    continue

        return False

    def scrape_car(self, car_name: str) -> bool:
        """Scrape images for a single car using multiple sources."""
        image_urls = []

        # Try Bing first (most reliable)
        image_urls.extend(self.search_bing_images(car_name, num_images=3))

        # Try DuckDuckGo if Bing fails
        if len(image_urls) < 2:
            image_urls.extend(self.search_duckduckgo_images(car_name, num_images=3))

        # Try Unsplash as backup
        if len(image_urls) < 2:
            image_urls.extend(self.search_unsplash_web(car_name, num_images=2))

        if image_urls:
            return self.download_car_image(car_name, image_urls)

        return False

    def scrape_all(self, car_list: List[str], delay: float = 2.0):
        """Scrape images for all cars."""
        total = len(car_list)
        successful = 0
        failed = 0

        print(f"\n{'='*70}")
        print(f"Enhanced Car Image Scraper v2")
        print(f"{'='*70}")
        print(f"Total cars: {total}")
        print(f"Output directory: {self.output_dir.absolute()}")
        print(f"Minimum quality: {self.min_width}x{self.min_height}px")
        print(f"{'='*70}\n")

        for idx, car_name in enumerate(car_list, 1):
            print(f"[{idx}/{total}] {car_name}... ", end="", flush=True)

            if self.scrape_car(car_name):
                print("✓")
                successful += 1
            else:
                print("✗")
                failed += 1

            time.sleep(delay)

        # Cleanup
        if self.driver:
            self.driver.quit()

        print(f"\n{'='*70}")
        print(f"Scraping Complete!")
        print(f"{'='*70}")
        print(f"Successful: {successful}")
        print(f"Failed: {failed}")
        print(f"Success rate: {(successful/total*100):.1f}%")
        print(f"Images saved to: {self.output_dir.absolute()}")
        print(f"{'='*70}\n")


def main():
    # CONFIGURATION
    OUTPUT_DIR = "car_images"
    NUM_CARS = 1000
    MIN_WIDTH = 800  # Lowered for better success rate
    MIN_HEIGHT = 600
    DELAY = 2.5  # Slightly longer delay to avoid rate limiting

    print(f"Loading car list... Total available: {len(UK_TOP_CARS)}")
    cars_to_scrape = UK_TOP_CARS[:NUM_CARS]

    scraper = CarImageScraperV2(
        output_dir=OUTPUT_DIR,
        min_width=MIN_WIDTH,
        min_height=MIN_HEIGHT
    )

    scraper.scrape_all(
        car_list=cars_to_scrape,
        delay=DELAY
    )


if __name__ == "__main__":
    main()
