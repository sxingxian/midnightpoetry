#!/bin/sh
# meshopt-compress the Blender exports; keep names and materials (the page finds parts by name).
# The mascots are also simplified a little (lighter on phones); the AO bake becomes a small greyscale JPEG.
cd "$(dirname "$0")"
for f in room objects; do
  gltf-transform optimize out/$f.glb out/$f.opt.glb --compress meshopt --texture-compress false --simplify false \
    --join false --instance false --flatten false --prune false --palette false 2>&1 | tail -1
done
for f in zeno zetes; do
  gltf-transform optimize out/$f.glb out/$f.opt.glb --compress meshopt --texture-compress false --simplify true --simplify-ratio 0.55 --simplify-error 0.0008 \
    --join false --instance false --flatten false --prune false --palette false 2>&1 | tail -1
done
python3 -c "
import cv2, numpy as np
im = cv2.GaussianBlur(cv2.medianBlur(cv2.imread('out/room_ao.png', 0), 3), (5, 5), 0)
lut = np.array([255 * (0.2 + 0.8 * (i / 255) ** 0.85) for i in range(256)], np.uint8)  # soften: never fully black
cv2.imwrite('out/room_ao.webp', cv2.LUT(im, lut), [cv2.IMWRITE_WEBP_QUALITY, 70])"
ls -la out/*.opt.glb out/room_ao.webp | awk '{print $5, $9}'
