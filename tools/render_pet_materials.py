"""Render pet shop props in Blender. See companion/models/SOURCES.md."""

import argparse
import math
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector


def bounds(objects):
    points = [obj.matrix_world @ Vector(corner) for obj in objects for corner in obj.bound_box]
    return [Vector(f(point[axis] for point in points) for axis in range(3)) for f in (min, max)]


def aim(obj, point):
    obj.rotation_euler = (Vector(point) - obj.location).to_track_quat('-Z', 'Y').to_euler()


def light(name, location, energy, size, color):
    data = bpy.data.lights.new(name, 'AREA')
    data.energy, data.shape, data.size, data.color = energy, 'DISK', size, color
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    obj.location = location
    aim(obj, (0, 0, 0))


def prepare_model(objects, item):
    if item not in {'cushion', 'lamp'}:
        return
    obj = max(objects, key=lambda mesh: len(mesh.data.vertices))
    mesh = bmesh.new()
    mesh.from_mesh(obj.data)
    # Group seams by position without welding them or changing UVs.
    links = {}
    positions = {vert: tuple(round(x, 5) for x in vert.co) for vert in mesh.verts}
    for pos in positions.values():
        links.setdefault(pos, set())
    for edge in mesh.edges:
        first, second = (positions[vert] for vert in edge.verts)
        links[first].add(second)
        links[second].add(first)
    removed = set()
    while links:
        queue, part = [next(iter(links))], set()
        while queue:
            pos = queue.pop()
            if pos in links:
                queue.extend(links.pop(pos))
                part.add(pos)
        y = sum(pos[1] for pos in part) / len(part)
        z = sum(pos[2] for pos in part) / len(part)
        if (item == 'cushion' and (z > .12 or y < -.28)) or (item == 'lamp' and y > .15 and z < .04):
            removed.update(part)
    bmesh.ops.delete(mesh, geom=[vert for vert, pos in positions.items() if pos in removed], context='VERTS')
    mesh.to_mesh(obj.data)
    mesh.free()
    obj.data.update()


def tune_materials(objects, item):
    for material in {m for obj in objects for m in obj.data.materials if m and m.use_nodes}:
        nodes = material.node_tree.nodes
        shader = next((node for node in nodes if node.type == 'BSDF_PRINCIPLED'), None)
        if shader is None:
            continue
        if item in {'scarf', 'cushion'}:
            base = shader.inputs['Base Color']
            if base.is_linked:
                previous = base.links[0].from_socket
                tint = nodes.new('ShaderNodeMixRGB')
                tint.blend_type = 'MULTIPLY'
                tint.inputs[0].default_value = .82
                tint.inputs[2].default_value = (1, .10, .22, 1) if item == 'scarf' else (.70, .29, .43, 1)
                material.node_tree.links.new(previous, tint.inputs[1])
                material.node_tree.links.new(tint.outputs[0], base)
        if item in {'halo', 'collar'}:
            shader.inputs['Metallic'].default_value = .66
            shader.inputs['Roughness'].default_value = .28
            if item == 'halo':
                shader.inputs['Emission Color'].default_value = (.20, .36, .86, 1)
                shader.inputs['Emission Strength'].default_value = .23


def render_item(item, source, output, turntable=False):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(source))
    objects = [obj for obj in bpy.context.scene.objects if obj.type == 'MESH']
    prepare_model(objects, item)
    root = bpy.data.objects.new('Normalized asset', None)
    bpy.context.collection.objects.link(root)
    for obj in objects:
        world = obj.matrix_world.copy()
        obj.parent = root
        obj.matrix_world = world
    # The source scarf is displayed laid flat. Rotate it upright for the shop.
    if item == 'scarf':
        root.rotation_euler = (math.radians(73), 0, math.radians(-18))
    bpy.context.view_layer.update()
    lo, hi = bounds(objects)
    scale = 2 / max(hi - lo)
    root.scale = (scale,) * 3
    root.location = -(hi + lo) * scale / 2
    bpy.context.view_layer.update()
    tune_materials(objects, item)

    scene = bpy.context.scene
    scene.world = bpy.data.worlds.new('Studio bounce')
    scene.world.use_nodes = True
    scene.world.node_tree.nodes['Background'].inputs[0].default_value = (.30, .32, .43, 1)
    scene.world.node_tree.nodes['Background'].inputs[1].default_value = .6
    light('Warm softbox', (-3, -4, 5), 610, 3.2, (1, .84, .72))
    light('Cool edge', (3, 2, 4), 820, 2.4, (.58, .72, 1))
    light('Front fill', (2, -4, 1.7), 250, 2.8, (1, .93, .88))
    light('Reflection strip', (-2.5, 1, 1), 300, 1.3, (1, .78, .51))
    angles = {
        'cushion': (1.7, -5, 3.5), 'basket': (1.3, -5, 2.2), 'lamp': (1.5, -5, 2.2),
        'fern': (1.4, -5, 2.2), 'crown': (.65, -5, 1.8), 'scarf': (.7, -5, 2.0),
        'collar': (.45, -5, 1.8), 'halo': (.4, -5, 1.2), 'scarf-fit': (.5, -5, 1.55),
    }
    bpy.ops.object.camera_add(location=angles[item])
    camera = bpy.context.object
    aim(camera, (0, 0, 0))
    camera.data.type = 'ORTHO'
    camera.data.ortho_scale = 3.0
    scene.camera = camera
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 36
    scene.cycles.use_denoising = False
    scene.render.resolution_x = scene.render.resolution_y = 440
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.view_settings.view_transform = 'AgX'
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'
    if turntable:
        scene.render.resolution_x = scene.render.resolution_y = 256
        scene.cycles.samples = 18
        origin = camera.location.copy()
        for frame in range(12):
            angle = math.tau * frame / 12
            camera.location.x = origin.x * math.cos(angle) - origin.y * math.sin(angle)
            camera.location.y = origin.x * math.sin(angle) + origin.y * math.cos(angle)
            aim(camera, (0, 0, 0))
            scene.render.filepath = str(output / f'{item}-{frame:02d}.png')
            bpy.ops.render.render(write_still=True)
    else:
        scene.render.filepath = str(output / f'{item}.png')
        bpy.ops.render.render(write_still=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('items', nargs='*')
    parser.add_argument('--turntable', action='store_true')
    args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:])
    args.output.mkdir(parents=True, exist_ok=True)
    local = Path(__file__).resolve().parents[1] / 'assets/pets/mini/companion/models'
    items = args.items or ['cushion', 'basket', 'lamp', 'fern', 'crown', 'scarf', 'scarf-fit', 'collar', 'halo']
    for item in items:
        source = args.source / f'{item}.glb'
        if not source.is_file():
            source = local / ('scarf.glb' if item == 'scarf-fit' else source.name)
        if not args.turntable or item != 'scarf-fit':
            render_item(item, source, args.output, args.turntable)


if __name__ == '__main__':
    main()
