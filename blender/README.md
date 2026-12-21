# 3D landing scenes: Blender sources

The models for the seven 3D landing scenes are built from code with Blender (5.3, as a Python module), then
compressed with meshopt. Built files are not committed here; the hashed copies the site serves are in `public/world/`.

```
pip install bpy==5.3.*                      # Blender as a Python module
python blender/shared/mascots.py            # Zeno and Zetes, rigged, with their clips
python blender/shared/valley_kit.py         # the building kit (also pines, pads, river lanterns)
python blender/studio/objects_kit.py        # the eight objects (book, globe, jar…)
python blender/<world>/<world>.py           # each world: isles/world_kit.py, valley/valley_world.py, studio/studio.py,
                                            #   planet/planet.py, train/train.py, book/book.py, sky/sky.py
# then for each .glb in blender/out/<folder>/:
npx gltf-transform meshopt in.glb out.opt.glb --palette false --join false --flatten false --prune false --instance false --simplify false
node scripts/world-assets.mjs               # hashed copies to public/world/, and src/worlds/assets.json + derived.json
```

The mascots are simplified to 55% of their triangles (`gltf-transform simplify --ratio 0.55`) and the studio's baked
shadows are saved as a softened WebP (`studio/room_ao.webp`), as in `optimize-studio.sh`.

Rules: models are added here in code and reviewed, never uploaded through the admin. A world's places, objects
and words are in `src/worlds/configs.ts`; its camera story and motion in `src/worlds/<id>/world.ts`.
