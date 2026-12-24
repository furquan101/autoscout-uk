#!/usr/bin/env python3
"""
Car Image Loader - Utility to load and work with the car image dataset
"""

import json
import os
from pathlib import Path
from typing import List, Dict, Optional
from PIL import Image
import random


class CarImageDataset:
    """Load and manage the car image dataset"""

    def __init__(self, images_dir: str = "car_images"):
        """
        Initialize the car image dataset loader.

        Args:
            images_dir: Path to the car_images directory
        """
        self.images_dir = Path(images_dir)
        self._cars = None
        self._index = None

    def load_all(self) -> List[Dict]:
        """
        Load all car metadata from the dataset.

        Returns:
            List of dictionaries containing car metadata and image paths
        """
        if self._cars is not None:
            return self._cars

        cars = []

        if not self.images_dir.exists():
            raise FileNotFoundError(f"Images directory not found: {self.images_dir}")

        for json_file in sorted(self.images_dir.glob("*.json")):
            try:
                with open(json_file, 'r') as f:
                    metadata = json.load(f)

                # Add image path
                image_path = json_file.with_suffix('.jpg')
                if image_path.exists():
                    metadata['image_path'] = str(image_path)
                    metadata['image_name'] = image_path.stem
                    cars.append(metadata)

            except Exception as e:
                print(f"Error loading {json_file}: {e}")

        self._cars = cars
        return cars

    def get_by_name(self, car_name: str) -> Optional[Dict]:
        """
        Get car data by name (fuzzy matching).

        Args:
            car_name: Car model name to search for

        Returns:
            Car metadata dict or None if not found
        """
        cars = self.load_all()
        car_name_lower = car_name.lower().replace(' ', '_').replace('-', '-')

        for car in cars:
            if car_name_lower in car['image_name'].lower():
                return car

        return None

    def get_by_brand(self, brand: str) -> List[Dict]:
        """
        Get all cars from a specific brand.

        Args:
            brand: Brand name (e.g., 'ford', 'bmw', 'toyota')

        Returns:
            List of car metadata dicts
        """
        cars = self.load_all()
        brand_lower = brand.lower()

        return [car for car in cars
                if brand_lower in car['image_name'].lower() or
                   brand_lower in car['car'].lower()]

    def get_random(self, count: int = 1) -> List[Dict]:
        """
        Get random car(s) from the dataset.

        Args:
            count: Number of random cars to return

        Returns:
            List of random car metadata dicts
        """
        cars = self.load_all()
        return random.sample(cars, min(count, len(cars)))

    def get_image(self, car_data: Dict) -> Image.Image:
        """
        Load the actual image for a car.

        Args:
            car_data: Car metadata dict

        Returns:
            PIL Image object
        """
        image_path = car_data.get('image_path')
        if not image_path:
            raise ValueError("Car data doesn't contain image_path")

        return Image.open(image_path)

    def list_brands(self) -> List[str]:
        """
        Get list of all brands in the dataset.

        Returns:
            Sorted list of unique brand names
        """
        cars = self.load_all()
        brands = set()

        for car in cars:
            # Extract brand from car name (first word)
            car_name = car['car'].split()[0].lower()
            # Also check image name
            image_name = car['image_name'].split('_')[0].lower()
            brands.add(car_name)
            brands.add(image_name)

        # Clean up common year prefixes
        brands = {b for b in brands if not b.isdigit()}

        return sorted(brands)

    def stats(self) -> Dict:
        """
        Get dataset statistics.

        Returns:
            Dictionary with dataset stats
        """
        cars = self.load_all()

        brands = self.list_brands()

        # Calculate total size
        total_size = sum(
            Path(car['image_path']).stat().st_size
            for car in cars
        )

        return {
            'total_cars': len(cars),
            'total_brands': len(brands),
            'total_size_mb': total_size / (1024 * 1024),
            'brands': brands[:20]  # Top 20 brands
        }

    def __len__(self) -> int:
        """Get number of cars in dataset"""
        return len(self.load_all())

    def __iter__(self):
        """Iterate through all cars"""
        return iter(self.load_all())


def main():
    """Example usage"""

    # Initialize dataset
    dataset = CarImageDataset(images_dir="../car_images")

    # Load all cars
    cars = dataset.load_all()
    print(f"Loaded {len(cars)} cars\n")

    # Show stats
    stats = dataset.stats()
    print(f"Dataset Statistics:")
    print(f"  Total cars: {stats['total_cars']}")
    print(f"  Total brands: {stats['total_brands']}")
    print(f"  Total size: {stats['total_size_mb']:.1f} MB")
    print(f"  Sample brands: {', '.join(stats['brands'][:10])}")
    print()

    # Get a specific car
    fiesta = dataset.get_by_name("Ford Fiesta")
    if fiesta:
        print(f"Found: {fiesta['car']}")
        print(f"  Dimensions: {fiesta['dimensions']}")
        print(f"  Path: {fiesta['image_path']}")
        print()

    # Get all BMWs
    bmws = dataset.get_by_brand("bmw")
    print(f"BMW models: {len(bmws)}")
    for bmw in bmws[:5]:
        print(f"  - {bmw['car']}")
    print()

    # Get random cars
    random_cars = dataset.get_random(3)
    print("Random cars:")
    for car in random_cars:
        print(f"  - {car['car']}")


if __name__ == "__main__":
    main()
