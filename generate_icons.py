import os
from PIL import Image, ImageDraw

def create_icon(size):
    # Create an image with transparent background
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    
    # Draw a gradient circular background
    # Since Pillow doesn't do radial gradients easily, we can draw nested circles
    for r in range(size, 0, -1):
        # Interpolate color from center to edge
        # Center is purple/pink (#7C8CF8 -> #EC4899), edge is darker purple
        ratio = r / size
        # Start color: #7C8CF8 (124, 140, 248)
        # End color: #EC4899 (236, 72, 153)
        red = int(124 + (236 - 124) * (1 - ratio))
        green = int(140 + (72 - 140) * (1 - ratio))
        blue = int(248 + (153 - 248) * (1 - ratio))
        
        # Calculate bounding box
        offset = (size - r) // 2
        draw.ellipse([offset, offset, size - offset, size - offset], fill=(red, green, blue, 255))
        
    # Draw a small white/yellow spark or star in the center
    # For simplicity, we can draw a cross with a circle, or a clean diamond/star
    center = size // 2
    glow_size = max(size // 4, 2)
    # Draw star shape
    draw.polygon([
        (center, center - glow_size),
        (center + glow_size // 2, center - glow_size // 2),
        (center + glow_size, center),
        (center + glow_size // 2, center + glow_size // 2),
        (center, center + glow_size),
        (center - glow_size // 2, center + glow_size // 2),
        (center - glow_size, center),
        (center - glow_size // 2, center - glow_size // 2)
    ], fill=(255, 255, 255, 255))
    
    return img

def main():
    os.makedirs("extension/icons", exist_ok=True)
    sizes = [16, 32, 48, 128]
    for size in sizes:
        img = create_icon(size)
        img.save(f"extension/icons/icon{size}.png")
        print(f"Generated icon{size}.png")

if __name__ == "__main__":
    main()
