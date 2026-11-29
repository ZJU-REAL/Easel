# 简体中文字体集合字面

Noto CJK 的 TTC 文件包含多个地区字面，默认的第一个通常是 JP。
共享脚本 `skills/shared/scripts/font_utils.py` 根据家族名选择 SC 字面，
保留所指定字体文件的粗细和衬线风格，不写死字面编号。
没有 SC 的集合及普通 TTF/OTF 文件继续使用原来的第一个字面。

Pillow 直接传入选中的字面索引。FFmpeg drawtext 和 Matplotlib 的文件入口不能
直接指定此索引，因此使用缓存的单字面字体副本。缓存只在首次使用或源字体变化时生成，
通过临时文件和原子替换写入，不修改系统字体。复制时保留原有字体数据，不重新计算字形边界。

缓存位于用户缓存目录的 `easel/font-faces`：Linux/macOS 使用 `XDG_CACHE_HOME`
或 `~/.cache`，Windows 优先使用 `LOCALAPPDATA`。
需要自定义位置时可设置 `EASEL_FONT_CACHE` 为可写目录。
删除这些生成的缓存文件后，下次使用时会重新生成。

集合字面处理依赖 fonttools，Easel 的安装依赖已包含它；不下载新字体或启动服务。
原来找不到字体时的备用字体和告警继续生效。
