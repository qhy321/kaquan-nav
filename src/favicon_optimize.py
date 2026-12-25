#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把缓存的站点图标（favicon）统一缩到 64px 以内并压缩体积。
用法:
  python3 favicon_optimize.py <file> [<file> ...]   # 处理指定文件（favicon.js 抓取新图标后调用）
  python3 favicon_optimize.py --dir <dir>            # 批量处理目录内全部图标
输出: 处理成功时在 stdout 打印最终文件路径（每行一个）。
"""
import os
import sys

MAX_SIZE = 64
SKIP_EXT = {"svg"}
RASTER_EXT = {"png", "jpg", "jpeg", "ico", "gif", "webp", "bmp"}


def optimize(path, force=False):
    ext = path.rsplit(".", 1)[-1].lower() if "." in os.path.basename(path) else ""
    if ext not in RASTER_EXT:
        return path if os.path.exists(path) else None

    try:
        orig_size = os.path.getsize(path)
        if orig_size == 0:
            return None
        if not force and orig_size <= 12000 and ext == "png":
            return path
        from PIL import Image
        im = Image.open(path)
        if ext == "ico":
            try:
                ico = im.ico
                sizes = ico.sizes()
                if sizes:
                    best = max(sizes, key=lambda s: s[0] * s[1])
                    im = ico.getimage(best)
            except Exception:
                pass
        try:
            im.seek(0)
        except Exception:
            pass
        im.load()

        if im.mode in ("RGBA", "LA") or (im.mode == "P" and "transparency" in im.info):
            im = im.convert("RGBA")
            has_alpha = True
        else:
            im = im.convert("RGB")
            has_alpha = False

        if max(im.size) > MAX_SIZE:
            im.thumbnail((MAX_SIZE, MAX_SIZE), Image.LANCZOS)

        out = path[: -(len(ext) + 1)] + ".png"
        # 先写临时文件，成功后原子替换，避免并发读到半截文件
        tmp = out + ".tmp"
        if has_alpha:
            try:
                im.save(tmp, "PNG", optimize=True)
            except Exception:
                im = im.convert("RGB")
                im.save(tmp, "PNG", optimize=True)
        else:
            im.save(tmp, "PNG", optimize=True)
        new_size = os.path.getsize(tmp)
        # 如果原图本来就很小的 PNG，不替换
        if not force and out == path and new_size >= orig_size and orig_size <= 20000:
            os.remove(tmp)
            return path
        os.replace(tmp, out)
        if out != path and os.path.exists(path):
            try:
                os.remove(path)
            except Exception:
                pass
        return out
    except Exception as e:
        sys.stderr.write("skip %s: %s\n" % (path, e))
        return None


def main():
    args = sys.argv[1:]
    if not args:
        sys.stderr.write("usage: favicon_optimize.py [--dir DIR | --force FILE... ] FILE...\n")
        return 2
    force = False
    files = []
    if args[0] == "--dir":
        d = args[1]
        for name in sorted(os.listdir(d)):
            p = os.path.join(d, name)
            if os.path.isfile(p):
                files.append(p)
    else:
        if args[0] == "--force":
            force = True
            args = args[1:]
        files = args
    total_before = total_after = 0
    changed = 0
    for p in files:
        if not os.path.isfile(p):
            continue
        before = os.path.getsize(p)
        out = optimize(p, force=True if force else False)
        if not out:
            continue
        after = os.path.getsize(out)
        total_before += before
        total_after += after
        changed += 1
        if args[0] == "--dir" and (before > 50000 or before != after):
            print("%9d -> %6d  %s" % (before, after, os.path.basename(out)))
        elif out:
            print(out)
    if args[0] == "--dir":
        print("TOTAL %d files: %d -> %d bytes" % (changed, total_before, total_after))


if __name__ == "__main__":
    sys.exit(main())
