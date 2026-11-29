import importlib.util
import shutil
import subprocess
import sys
from pathlib import Path

import pytest
from PIL import Image, ImageDraw, ImageFont
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTCollection

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "skills/shared/scripts"))
import font_utils


def load(relative):
    spec = importlib.util.spec_from_file_location("font_consumer", ROOT / relative)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def small_font(family, width):
    builder = FontBuilder(1000, isTTF=True)
    builder.setupGlyphOrder([".notdef", "A"])
    builder.setupCharacterMap({65: "A"})
    pen = TTGlyphPen(None)
    pen.moveTo((0, 0)); pen.lineTo((width, 0)); pen.lineTo((width, 700)); pen.lineTo((0, 700)); pen.closePath()
    builder.setupGlyf({".notdef": TTGlyphPen(None).glyph(), "A": pen.glyph()})
    builder.setupHorizontalMetrics({".notdef": (500, 0), "A": (width + 100, 0)})
    builder.setupHorizontalHeader(ascent=800, descent=-200)
    builder.setupNameTable({"familyName": family, "styleName": "Bold", "uniqueFontIdentifier": family,
                           "fullName": family + " Bold", "psName": family.replace(" ", "") + "-Bold"})
    builder.setupOS2(sTypoAscender=800, sTypoDescender=-200, usWinAscent=800, usWinDescent=200)
    builder.setupPost()
    return builder.font


@pytest.fixture
def collection(tmp_path, monkeypatch):
    monkeypatch.setenv("EASEL_FONT_CACHE", str(tmp_path / "cache"))
    path = tmp_path / "sample.ttc"
    fonts = TTCollection()
    fonts.fonts = [small_font("Demo JP", 100), small_font("Demo SC", 700), small_font("Demo TC", 300)]
    fonts.save(path)
    return path


def bitmap(font, text="A"):
    image = Image.new("L", (500, 130))
    ImageDraw.Draw(image).text((5, 5), text, font=font, fill=255)
    return image.tobytes()


def test_collection_selects_by_name_not_fixed_index_and_keeps_style(collection):
    assert font_utils.font_face_index(collection) == 1
    actual = font_utils.pillow_font(collection, 40)
    expected = ImageFont.truetype(str(collection), 40, index=1)
    assert actual.getname() == ("Demo SC", "Bold")
    assert bitmap(actual) == bitmap(expected)
    assert bitmap(actual) != bitmap(ImageFont.truetype(str(collection), 40))


def test_single_font_cache_is_reused_and_preserves_the_source(collection):
    source = collection.read_bytes()
    selected = Path(font_utils.single_font_path(collection))
    assert selected != collection and ImageFont.truetype(str(selected), 40).getname() == ("Demo SC", "Bold")
    stamp = selected.stat().st_mtime_ns
    assert font_utils.single_font_path(collection) == str(selected)
    assert selected.stat().st_mtime_ns == stamp and collection.read_bytes() == source
    assert not list(selected.parent.glob('.face-*'))
    selected.write_bytes(b"damaged cache")
    assert ImageFont.truetype(font_utils.single_font_path(collection), 40).getname() == ("Demo SC", "Bold")


def test_collections_without_sc_and_single_fonts_keep_face_zero(tmp_path):
    source = tmp_path / "other.ttc"
    fonts = TTCollection(); fonts.fonts = [small_font("Other JP", 100), small_font("Other TC", 300)]; fonts.save(source)
    assert font_utils.font_face_index(source) == 0
    assert font_utils.single_font_path(source) == str(source)
    single = tmp_path / "single.ttf"; small_font("Custom Family", 200).save(single)
    assert font_utils.single_font_path(single) == str(single)
    assert font_utils.pillow_font(single, 30).getname() == ("Custom Family", "Bold")


def test_collection_cache_invalidates_when_source_changes(collection):
    initial = font_utils.single_font_path(collection)
    fonts = TTCollection(); fonts.fonts = [small_font("Other JP", 100), small_font("Other TC", 300), small_font("Other SC", 400)]; fonts.save(collection)
    assert font_utils.font_face_index(collection) == 2
    assert font_utils.single_font_path(collection) != initial


@pytest.mark.parametrize("consumer", ["skills/shared/scripts/image_ops.py", "skills/shared/scripts/meme_ops.py",
                                    "skills/builtin/xhs-note-creator/scripts/text_on_image.py"])
def test_pillow_consumers_use_selected_face(collection, consumer):
    module = load(consumer)
    if hasattr(module, "_load_font"):
        font = module._load_font(str(collection), 30)
    elif hasattr(module, "load_font"):
        font = module.load_font(str(collection), 30)
    else:
        font, _ = module._fit_font(ImageDraw.Draw(Image.new("RGB", (500, 100))), "A", str(collection), 450, 30)
    assert font.getname() == ("Demo SC", "Bold")


def test_matplotlib_consumer_registers_the_selected_face(collection, monkeypatch):
    module = load("skills/builtin/infographic/scripts/gif_chart.py")
    monkeypatch.setattr(module, "_CN_FONT_CANDIDATES", [str(collection)])
    with module.plt.rc_context():
        module._setup_font()
        assert module.plt.rcParams["font.sans-serif"][0] == "Demo SC"
        path = module.font_manager.findfont(module.font_manager.FontProperties(family="Demo SC"), fallback_to_default=False)
        assert module.font_manager.FontProperties(fname=path).get_name() == "Demo SC"
        assert Path(path).resolve() == Path(font_utils.single_font_path(collection)).resolve()


def frame(font_option):
    return subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "color=black:s=500x130:r=1",
                           "-vf", f"drawtext={font_option}:text=A:fontsize=40:fontcolor=white:x=5:y=5",
                           "-frames:v", "1", "-threads", "1", "-f", "rawvideo", "-pix_fmt", "gray", "pipe:1"],
                          capture_output=True, timeout=15, check=True).stdout


@pytest.mark.skipif(not shutil.which("ffmpeg"), reason="FFmpeg unavailable")
def test_drawtext_reads_selected_face_and_handles_filter_path_characters(collection, tmp_path):
    selected = Path(font_utils.single_font_path(collection))
    odd = tmp_path / "font'comma,semi;.ttf"; shutil.copyfile(selected, odd)
    assert frame(font_utils.drawtext_font(collection)) == frame(font_utils.drawtext_font(odd))
    jp = collection.parent / "jp.ttf"; small_font("Demo JP", 100).save(jp)
    assert frame(font_utils.drawtext_font(collection)) != frame(font_utils.drawtext_font(jp))


@pytest.mark.parametrize("name", ["NotoSansCJK-Regular.ttc", "NotoSansCJK-Bold.ttc", "NotoSerifCJK-Regular.ttc"])
def test_real_noto_cjk_face_matches_sc_bitmap(tmp_path, monkeypatch, name):
    source = Path('/usr/share/fonts/opentype/noto') / name
    if not source.exists(): pytest.skip("Noto CJK collection unavailable")
    monkeypatch.setenv("EASEL_FONT_CACHE", str(tmp_path / "cache"))
    selected = font_utils.pillow_font(source, 40)
    assert selected.getname()[0].endswith("SC")
    text = "骨直令复配素颜出门"
    assert bitmap(selected, text) == bitmap(ImageFont.truetype(str(source), 40, index=2), text)
    assert bitmap(selected, text) != bitmap(ImageFont.truetype(str(source), 40, index=0), text)
    materialized = ImageFont.truetype(font_utils.single_font_path(source), 40)
    assert bitmap(materialized, text) == bitmap(selected, text)
