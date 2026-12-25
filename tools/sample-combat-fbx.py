"""Optional offline animation authoring helper. Run with Blender, not at runtime.
blender -b --disable-autoexec --python tools/sample-combat-fbx.py -- <fbx-folder> <output-json> [clipId=filename ...]
Only samples supplied FBX files; no mesh assets are exported.
"""
import bpy
import hashlib
import json
import pathlib
import re
import sys
from mathutils import Quaternion
args=sys.argv[sys.argv.index("--")+1:]
folder=pathlib.Path(args[0]);out=pathlib.Path(args[1])
def key(name):
    return re.sub(r"[^a-z0-9]","",name.lower()).removeprefix("mixamorig")
def rotation(matrix):
    q=matrix.to_quaternion().normalized()
    return [q.x,q.y,q.z,q.w]
def sample(file):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=str(file.resolve()),use_anim=True)
    objects=[o for o in bpy.context.scene.objects if o.type=="ARMATURE"]
    assert len(objects)==1
    arm=objects[0]
    bones=sorted(arm.data.bones,key=lambda b:key(b.name))
    names=[key(b.name) for b in bones]
    assert len(names)==33 and len(set(names))==33
    rest={key(b.name):{"q":rotation(arm.matrix_world@b.matrix_local),"p":list(arm.matrix_world@b.head_local),"parent":key(b.parent.name) if b.parent else None} for b in bones}
    action=arm.animation_data.action
    start,end=map(int,action.frame_range)
    frames=[]
    for i in range(start,end+1):
        bpy.context.scene.frame_set(i)
        frame={}
        for b in bones:
            p=arm.pose.bones[b.name]
            frame[key(b.name)]={"q":rotation(arm.matrix_world@p.matrix),"p":list(arm.matrix_world@p.head)}
        frames.append(frame)
    return {"source":file.name,"sha256":hashlib.sha256(file.read_bytes()).hexdigest(),"fps":bpy.context.scene.render.fps/bpy.context.scene.render.fps_base,"rest":rest,"frames":frames}
entries=dict(arg.split("=",1) for arg in args[2:]) if len(args)>2 else {"punch":"Punching.fbx","receive":"Receive Uppercut To The Face.fbx"}
for clip_id, filename in entries.items():
    if not re.fullmatch(r"[a-z][a-z0-9-]*",clip_id) or pathlib.Path(filename).name!=filename or not filename.endswith(".fbx"):
        raise ValueError("Invalid source selection")
out.write_text(json.dumps({"clips":{clip_id:sample(folder/filename) for clip_id,filename in entries.items()}}))
print("Sampled",len(entries),"supplied clips into",out)
