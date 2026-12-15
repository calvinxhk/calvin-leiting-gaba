"""Render the concentric moving assemblies of the sidebar station in axial view."""

import math
import random
import sys

import bpy
from mathutils import Matrix, Vector

TURN = math.tau
deg = math.radians


# ---------------------------------------------------------------- geometry


class Shape:
    """Faces collected in plain lists, with a material and shading per face."""

    def __init__(self):
        self.points = []
        self.faces = []
        self.slots = []
        self.materials = []
        self.smooth = []

    def add(self, points):
        start = len(self.points)
        self.points.extend(points)
        return start

    def face(self, corners, material, smooth=False):
        if material not in self.slots:
            self.slots.append(material)
        self.faces.append(corners)
        self.materials.append(self.slots.index(material))
        self.smooth.append(smooth)

    def build(self, name, library):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata([tuple(point) for point in self.points], [], self.faces)
        for slot in self.slots:
            mesh.materials.append(library[slot])
        mesh.polygons.foreach_set("material_index", self.materials)
        mesh.polygons.foreach_set("use_smooth", self.smooth)
        mesh.update()
        return mesh


def at(angle, radius, height):
    """A frame on the wheel: x points outward, y along the rim, z along the axis."""
    return Matrix.Rotation(angle, 4, "Z") @ Matrix.Translation((radius, 0, height))


CUBE = [
    (0, 4, 6, 2),
    (1, 3, 7, 5),
    (0, 1, 5, 4),
    (2, 6, 7, 3),
    (0, 2, 3, 1),
    (4, 5, 7, 6),
]


def box(shape, frame, size, material):
    sx, sy, sz = (value / 2 for value in size)
    start = shape.add(
        frame
        @ Vector(
            (
                sx * (1 if i & 1 else -1),
                sy * (1 if i & 2 else -1),
                sz * (1 if i & 4 else -1),
            )
        )
        for i in range(8)
    )
    for corners in CUBE:
        shape.face([start + corner for corner in corners], material)


def beam(shape, start, end, width, material, frame=None):
    start, end = Vector(start), Vector(end)
    along = end - start
    turn = along.to_track_quat("Z", "Y").to_matrix().to_4x4()
    place = Matrix.Translation((start + end) / 2) @ turn
    box(
        shape,
        (frame @ place) if frame else place,
        (width, width, along.length),
        material,
    )


def sweep(shape, profile, start, end, material, caps=True, frame=None, step=2.0):
    """Turn a closed outline of (radius, height) points around the axis."""
    count = max(1, math.ceil(math.degrees(abs(end - start)) / step))
    angles = [start + (end - start) * index / count for index in range(count + 1)]
    place = frame or Matrix.Identity(4)

    def point(corner, angle):
        radius, height = corner
        return place @ Vector(
            (radius * math.cos(angle), radius * math.sin(angle), height)
        )

    total = len(profile)
    for index in range(total):
        first, second = profile[index], profile[(index + 1) % total]
        name = (
            material[index % len(material)]
            if isinstance(material, (list, tuple))
            else material
        )
        # Each side keeps its own points: smooth along the rim, sharp between sides.
        base = shape.add(
            point(corner, angle) for angle in angles for corner in (first, second)
        )
        for slice_ in range(count):
            a = base + slice_ * 2
            shape.face([a, a + 2, a + 3, a + 1], name, smooth=True)
    if caps:
        name = material[0] if isinstance(material, (list, tuple)) else material
        base = shape.add(point(corner, angles[0]) for corner in profile)
        shape.face([base + index for index in range(total)], name)
        base = shape.add(point(corner, angles[-1]) for corner in profile)
        shape.face([base + index for index in reversed(range(total))], name)


def slab(low, high, start, end):
    return [(low, start), (high, start), (high, end), (low, end)]


def frustum(
    shape, frame, start, end, radius, material, tip=None, sides=32, caps=(True, True)
):
    tip = radius if tip is None else tip
    ring = [TURN * index / sides for index in range(sides)]

    def circle(size, height):
        return [
            frame @ Vector((size * math.cos(a), size * math.sin(a), height))
            for a in ring
        ]

    base = shape.add(circle(radius, start) + circle(tip, end))
    for index in range(sides):
        following = (index + 1) % sides
        shape.face(
            [
                base + index,
                base + following,
                base + sides + following,
                base + sides + index,
            ],
            material,
            smooth=True,
        )
    if caps[0]:
        low = shape.add(circle(radius, start))
        shape.face([low + index for index in reversed(range(sides))], material)
    if caps[1]:
        high = shape.add(circle(tip, end))
        shape.face([high + index for index in range(sides)], material)


HULLS = ["hull_a", "hull_a", "hull_b", "hull_b", "hull_b", "hull_c"]


def face_plates(shape, rng, inner, outer, height, start, end, forward=1, cut=(2, 4)):
    """Plating on the flat side of the ring."""
    count = rng.randint(*cut)
    cuts = sorted(rng.uniform(0.18, 0.82) for _ in range(count - 1))
    edges = [0.0, *cuts, 1.0]
    for first, second in zip(edges, edges[1:]):
        if second - first < 0.12 or rng.random() < 0.1:
            continue
        thick = rng.choice((0.03, 0.045, 0.06)) * forward
        a = start + (end - start) * first + deg(0.15)
        b = start + (end - start) * second - deg(0.15)
        low, high = sorted((height, height + thick))
        sweep(shape, slab(inner, outer, low, high), a, b, rng.choice(HULLS))


def lights(shape, rng, outline, start, end, length, gap, dark=0.2, frame=None):
    """A row of lit ports. A few are always dark."""
    pitch = deg(length + gap)
    count = int((end - start + deg(gap)) / pitch)
    slack = (end - start) - count * pitch + deg(gap)
    for index in range(count):
        a = start + slack / 2 + index * pitch
        sweep(
            shape,
            outline,
            a,
            a + deg(length),
            "glass" if rng.random() < dark else "window",
            frame=frame,
            step=3,
        )


# ------------------------------------------------------------- the wheel


def material(name, colour, metallic, roughness, glow=0.0, mottle=0.0, bump=0.0):
    item = bpy.data.materials.new(name)
    if not item.node_tree:
        item.use_nodes = True
    tree = item.node_tree
    tree.nodes.clear()
    output = tree.nodes.new("ShaderNodeOutputMaterial")
    shader = tree.nodes.new("ShaderNodeBsdfPrincipled")
    tree.links.new(shader.outputs["BSDF"], output.inputs["Surface"])
    shader.inputs["Base Color"].default_value = (*colour, 1)
    shader.inputs["Metallic"].default_value = metallic
    shader.inputs["Roughness"].default_value = roughness
    if glow:
        shader.inputs["Emission Color"].default_value = (*colour, 1)
        shader.inputs["Emission Strength"].default_value = glow
    if mottle or bump:
        # Keep wear marks on the metal when the wheel turns.
        coordinates = tree.nodes.new("ShaderNodeTexCoord")
        if mottle:
            noise = tree.nodes.new("ShaderNodeTexNoise")
            noise.inputs["Scale"].default_value = 1.7
            noise.inputs["Detail"].default_value = 5
            tree.links.new(coordinates.outputs["Object"], noise.inputs["Vector"])
            ramp = tree.nodes.new("ShaderNodeValToRGB")
            ramp.color_ramp.elements[0].position = 0.3
            ramp.color_ramp.elements[0].color = (
                *(channel * (1 - mottle) for channel in colour),
                1,
            )
            ramp.color_ramp.elements[1].position = 0.72
            ramp.color_ramp.elements[1].color = (
                *(min(1, channel * (1 + mottle)) for channel in colour),
                1,
            )
            tree.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
            tree.links.new(ramp.outputs["Color"], shader.inputs["Base Color"])
        if bump:
            grain = tree.nodes.new("ShaderNodeTexNoise")
            grain.inputs["Scale"].default_value = 9
            grain.inputs["Detail"].default_value = 3
            tree.links.new(coordinates.outputs["Object"], grain.inputs["Vector"])
            relief = tree.nodes.new("ShaderNodeBump")
            relief.inputs["Strength"].default_value = bump
            relief.inputs["Distance"].default_value = 0.05
            tree.links.new(grain.outputs["Fac"], relief.inputs["Height"])
            tree.links.new(relief.outputs["Normal"], shader.inputs["Normal"])
    return item


def materials(mode):
    day = mode == "day"
    lift = 1.45 if day else 1.0

    def tone(*colour):
        return tuple(min(1.0, channel * lift) for channel in colour)

    return {
        "hull_a": material(
            "hull_a", tone(0.63, 0.63, 0.64), 0.55, 0.46, mottle=0.16, bump=0.12
        ),
        "hull_b": material(
            "hull_b", tone(0.43, 0.43, 0.45), 0.6, 0.5, mottle=0.2, bump=0.12
        ),
        "hull_c": material(
            "hull_c", tone(0.24, 0.245, 0.26), 0.65, 0.48, mottle=0.2, bump=0.1
        ),
        "dark": material(
            "dark", (0.1, 0.105, 0.115) if day else (0.035, 0.04, 0.05), 0.4, 0.5
        ),
        "truss": material("truss", tone(0.5, 0.51, 0.54), 0.75, 0.42),
        "foil": material("foil", (0.9, 0.6, 0.2), 1.0, 0.32, bump=0.3),
        "glass": material("glass", (0.03, 0.035, 0.05), 0.2, 0.15),
        "window": material(
            "window", (1.0, 0.40, 0.088), 0.0, 0.4, glow=3.8 if day else 11
        ),
    }


def sun(name, origin, colour, strength, spread):
    lamp = bpy.data.lights.new(name, "SUN")
    lamp.color = colour
    lamp.energy = strength
    lamp.angle = deg(spread)
    item = bpy.data.objects.new(name, lamp)
    # A sun shines down its own -Z, from where it stands toward the scene.
    item.rotation_euler = Vector(origin).normalized().to_track_quat("Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(item)
    return item


def sky(mode):
    """What the hull reflects and the soft light that fills its shadows."""
    world = bpy.data.worlds.new("sky")
    if not world.node_tree:
        world.use_nodes = True
    tree = world.node_tree
    tree.nodes.clear()
    output = tree.nodes.new("ShaderNodeOutputWorld")
    light = tree.nodes.new("ShaderNodeBackground")
    tree.links.new(light.outputs["Background"], output.inputs["Surface"])
    coordinates = tree.nodes.new("ShaderNodeTexCoord")
    facing = tree.nodes.new("ShaderNodeVectorMath")
    facing.operation = "DOT_PRODUCT"
    tree.links.new(coordinates.outputs["Generated"], facing.inputs[0])
    remap = tree.nodes.new("ShaderNodeMapRange")
    remap.inputs["From Min"].default_value = -1
    remap.inputs["From Max"].default_value = 1
    tree.links.new(facing.outputs["Value"], remap.inputs["Value"])
    ramp = tree.nodes.new("ShaderNodeValToRGB")
    tree.links.new(remap.outputs["Result"], ramp.inputs["Fac"])
    tree.links.new(ramp.outputs["Color"], light.inputs["Color"])
    stops = ramp.color_ramp.elements
    if mode == "day":
        # Bright cloud below, blue overhead.
        facing.inputs[1].default_value = (0, 0, 1)
        stops[0].position, stops[0].color = 0.0, (1.0, 1.0, 1.0, 1)
        stops[1].position, stops[1].color = 1.0, (0.4, 0.62, 1.0, 1)
        middle = stops.new(0.52)
        middle.color = (0.86, 0.92, 1.0, 1)
        light.inputs["Strength"].default_value = 1.15
    else:
        # The lit moon lies below and to the right. The rest of the sky is black.
        facing.inputs[1].default_value = Vector((0.45, -0.1, -0.88)).normalized()
        stops[0].position, stops[0].color = 0.0, (0.004, 0.006, 0.012, 1)
        stops[1].position, stops[1].color = 1.0, (0.13, 0.16, 0.22, 1)
        middle = stops.new(0.62)
        middle.color = (0.006, 0.009, 0.018, 1)
        light.inputs["Strength"].default_value = 1.0
    return world


def assembly(front):
    """Two decks of the centrifuge. Dimensions are in metres."""
    rng = random.Random(972)
    shape = Shape()
    z = 0.32 if front else -0.32
    for r, w in [(1.04, 0.77), (8.37, 0.11), (8.62, 0.7), (9.41, 0.08)]:
        sweep(shape, slab(r, r + w, z - 0.12, z), 0, TURN, "dark", caps=False, step=0.8)
    for i in range(48):
        a = deg(i * 7.5)
        b = a + deg(7.5)
        mat = rng.choice(HULLS) if front else "hull_c"
        sweep(shape, slab(8.59, 9.38, z, z + 0.06), a + 0.005, b - 0.005, mat, step=1)
        face_plates(shape, rng, 9.03, 9.34, z + 0.06, a, b)
        if i % 8 in (1, 2, 4, 7) and front:
            sweep(
                shape,
                slab(8.64, 8.98, z + 0.056, z + 0.07),
                a + 0.009,
                b - 0.009,
                "glass",
            )
            lights(
                shape,
                rng,
                slab(8.72, 8.89, z + 0.07, z + 0.09),
                a + 0.012,
                b - 0.012,
                0.78,
                0.35,
                dark=0.17,
            )
        else:
            face_plates(shape, rng, 8.64, 8.98, z + 0.06, a, b)
        for j in range(5):
            box(
                shape,
                at(a + rng.uniform(0.008, 0.116), rng.uniform(9.02, 9.3), z + 0.14),
                (rng.uniform(0.04, 0.17), rng.uniform(0.06, 0.24), 0.12),
                rng.choice(("truss", "dark", "hull_b", "hull_a")),
            )
        if i % 4 == 0:
            sweep(shape, slab(8.37, 8.56, z, z + 0.06), a + 0.012, b - 0.012, "hull_b")
        if i % 2 == 0:
            box(shape, at(a, 8.94, z + 0.13), (1.05, 0.075, 0.11), "truss")
        if i % 6 == 0:
            sweep(shape, slab(8.45, 8.53, z, z + 0.04), a, b, "foil")
    for i in range(4):
        a = deg(90 * i + 21)
        frame = at(a, 0, 0)
        for side in (-1, 1):
            y = side * (0.32 if front else 0.40)
            for offset, thick, mat in [
                (0, 0.11, "hull_a"),
                (0.092, 0.04, "truss"),
                (-0.078, 0.04, "foil" if i % 2 else "hull_c"),
            ]:
                beam(
                    shape,
                    (1.34, y + offset, z),
                    (8.68, y + offset, z),
                    thick,
                    mat,
                    frame,
                )
            for j in range(10):
                x = 1.58 + 0.68 * j
                beam(shape, (x, y, z - 0.19), (x + 0.32, y, z), 0.048, "truss", frame)
                box(
                    shape,
                    frame @ Matrix.Translation((x, y, z + 0.06)),
                    (0.08, 0.18, 0.07),
                    "dark",
                )
        for j in range(10):
            x = 1.58 + 0.68 * j
            side = 1 if (j % 2 == 0) == front else -1
            beam(
                shape,
                (x, side * 0.33, z),
                (x + 0.68, -side * 0.33, z),
                0.070,
                "truss",
                frame,
            )
            beam(shape, (x, 0.35, z), (x, -0.35, z), 0.047, "hull_c", frame)
        if not front:
            frustum(
                shape,
                frame
                @ Matrix.Rotation(deg(90), 4, "Y")
                @ Matrix.Translation((0.34, 0, 0)),
                1.20,
                8.37,
                0.17,
                "hull_c",
                sides=16,
            )
        for x, length, w in [
            (1.75, 1.21, 1.55),
            (3.4, 0.25, 1.01),
            (6.2, 0.18, 1.04),
            (8.14, 0.96, 1.35),
        ]:
            box(shape, at(a, x, z), (length, w, 0.32), "hull_c")
            for k in range(5):
                box(
                    shape,
                    frame @ Matrix.Translation((x, (k - 2) * w / 5, z + 0.18)),
                    (length * 0.94, w / 5 - 0.018, 0.06),
                    rng.choice(HULLS),
                )
            for end in (-1, 1):
                box(
                    shape,
                    at(a, x + end * length * 0.43, z + 0.21),
                    (0.045, w, 0.06),
                    "truss",
                )
            if length > 0.8:
                for j in range(16):
                    box(
                        shape,
                        frame
                        @ Matrix.Translation(
                            (
                                x + rng.uniform(-0.34, 0.34),
                                rng.uniform(-0.54, 0.54),
                                z + 0.25,
                            )
                        ),
                        (rng.uniform(0.05, 0.2), rng.uniform(0.04, 0.24), 0.13),
                        rng.choice(HULLS + ["dark", "truss"]),
                    )
        if i % 2 == 0:
            angle = a + deg(38)
            box(shape, at(angle, 8.09, z), (0.90, 1.48, 0.50), "hull_c")
            for h in range(6):
                box(
                    shape,
                    at(angle, 8.08, z)
                    @ Matrix.Translation((0, (h - 2.5) * 0.23, 0.27)),
                    (0.81, 0.21, 0.08),
                    rng.choice(HULLS),
                )
            box(shape, at(angle, 7.92, z + 0.35), (0.12, 1.05, 0.02), "dark")
            for h in range(5):
                box(
                    shape,
                    at(angle, 7.92, z + 0.366)
                    @ Matrix.Translation((0, (h - 2) * 0.20, 0)),
                    (0.08, 0.14, 0.02),
                    "window" if h != 1 else "glass",
                )
        # Two feed lines over the cross bracing. Break the long runs at
        # regular intervals with flanges and access collars.
        if front:
            for y in (-0.22, 0.24):
                pipe = (
                    frame
                    @ Matrix.Translation((0, y, z + 0.10))
                    @ Matrix.Rotation(deg(90), 4, "Y")
                )
                frustum(shape, pipe, 2.1, 7.9, 0.035, "hull_a", sides=10)
                for x in [2.88, 4.36, 5.78, 7.06]:
                    frustum(
                        shape,
                        pipe,
                        x,
                        x + 0.06,
                        0.057,
                        "foil" if y < 0 else "dark",
                        sides=10,
                    )
            for x in [2.76, 5.2, 7.26]:
                box(shape, at(a, x, z + 0.16), (0.045, 0.79, 0.054), "truss")
                box(shape, at(a, x + 0.085, z + 0.16), (0.03, 0.79, 0.054), "dark")
            # Shielding on the inner drum rotates behind the docking arm.
            for k in range(8):
                t = a + k * TURN / 32
                sweep(
                    shape,
                    slab(1.12, 1.8, z + 0.04, z + 0.11),
                    t,
                    t + 0.178,
                    rng.choice(HULLS),
                )
                sweep(
                    shape,
                    slab(1.49, 1.64, z + 0.11, z + 0.13),
                    t + 0.022,
                    t + 0.152,
                    "dark",
                )
                box(shape, at(t + 0.1, 1.62, z + 0.16), (0.12, 0.07, 0.09), "truss")
    return shape


def render(mode, destination, samples):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    stage = bpy.context.scene
    library = materials(mode)
    layers = []
    for name in ("fore", "aft"):
        mesh = assembly(name == "fore").build(name, library)
        item = bpy.data.objects.new(name, mesh)
        stage.collection.objects.link(item)
        layers.append(item)
    lens = bpy.data.cameras.new("optics")
    lens.type = "ORTHO"
    lens.ortho_scale = 20
    eye = bpy.data.objects.new("observer", lens)
    eye.location = (0, 0, 40)
    stage.collection.objects.link(eye)
    stage.camera = eye
    stage.world = sky(mode)
    sun(
        "key",
        (-0.88, 0.27, 0.37),
        (1.0, 0.92, 0.80),
        7.4 if mode == "day" else 6.7,
        2.5,
    )
    sun("bounce", (0.2, -0.72, 0.2), (0.58, 0.74, 1.0), 0.84, 28)
    sun("rim", (0.75, 0.4, -0.2), (0.80, 0.93, 1), 1.15, 6)
    render = stage.render
    render.engine = "CYCLES"
    render.resolution_x = render.resolution_y = 1024
    render.resolution_percentage = 100
    render.film_transparent = True
    render.image_settings.file_format = "PNG"
    render.image_settings.color_mode = "RGBA"
    render.use_persistent_data = True
    render.use_motion_blur = False
    cycles = stage.cycles
    cycles.samples = samples
    cycles.use_adaptive_sampling = False
    cycles.seed = 7
    cycles.use_denoising = True
    cycles.max_bounces = 6
    cycles.device = "GPU"
    try:
        preferences = bpy.context.preferences.addons["cycles"].preferences
        preferences.compute_device_type = "METAL"
        preferences.get_devices()
        for device in preferences.devices:
            device.use = True
    except Exception as problem:
        print("rendering on the CPU:", problem)
        cycles.device = "CPU"
    for name in ("AgX", "Filmic", "Standard"):
        try:
            stage.view_settings.view_transform = name
            break
        except TypeError:
            continue
    looks = [
        item.identifier
        for item in stage.view_settings.bl_rna.properties["look"].enum_items
    ]
    for look in ("AgX - Medium High Contrast", "Medium High Contrast"):
        if look in looks:
            stage.view_settings.look = look
            break
    stage.view_settings.exposure = 0.0
    for item in layers:
        for layer in layers:
            layer.visible_camera = layer == item
        render.filepath = destination + "/" + mode + "-" + item.name + ".png"
        bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1 :]
    for mode in ["day", "night"]:
        render(mode, args[0], int(args[1]) if len(args) > 1 else 128)
