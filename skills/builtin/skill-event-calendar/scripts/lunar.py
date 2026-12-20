#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""lunar.py — 农历 ↔ 公历换算（基于 lunar-lite，覆盖 1900-2100）。

skill-event-calendar 承诺"日期不出错"，但农历→公历换算靠 LLM 估算易错。
本脚本调用 lunar-lite 离线换算，结果与香港天文台年表逐日核对过。

用法：
    # 农历 → 公历（2025 农历正月初一 = 春节）
    python3 lunar.py l2s 2025 1 1
    python3 lunar.py l2s 2023 2 1 --leap        # 闰二月初一
    # 公历 → 农历
    python3 lunar.py s2l 2025-10-06
    # 某农历节日在指定公历年的日期
    python3 lunar.py festival 中秋 2025
    python3 lunar.py festival --list            # 列出支持的节日
    # 自测锚点
    python3 lunar.py selftest

依赖：lunar-lite（pip install lunar-lite，MIT），已列入项目 pyproject.toml。
来源说明见本目录同级 SKILL 的 EASEL-META.md。JSON 输出加 --json。
"""

import argparse
import json
import sys
from datetime import date, timedelta

try:
    import lunar_lite
except ImportError:  # pragma: no cover - 环境缺依赖时给出明确提示
    sys.exit("错误：缺少依赖 lunar-lite，请先运行 pip install lunar-lite")

_BASE_YEAR = 1900
_MAX_YEAR = 2100
# 农历 1900 年正月初一 == 公历 1900-01-31
_BASE_DATE = date(1900, 1, 31)


def _check_year(y: int) -> None:
    if y < _BASE_YEAR or y > _MAX_YEAR:
        raise ValueError(f"年份 {y} 超出支持范围 {_BASE_YEAR}-{_MAX_YEAR}")


def leap_month(y: int) -> int:
    """返回农历 y 年的闰月月份（1-12），无闰月返回 0。"""
    _check_year(y)
    return lunar_lite.leap_month(y) or 0


def leap_days(y: int) -> int:
    """闰月天数（无闰月为 0）。"""
    lm = leap_month(y)
    return lunar_lite.lunar_month_days(y, lm, True) if lm else 0


def month_days(y: int, m: int) -> int:
    """农历 y 年第 m 个普通月（1-12）的天数。"""
    _check_year(y)
    return lunar_lite.lunar_month_days(y, m, False)


def year_days(y: int) -> int:
    """农历 y 年总天数。"""
    return sum(month_days(y, m) for m in range(1, 13)) + leap_days(y)


def l2s(year: int, month: int, day: int, is_leap: bool = False) -> date:
    """农历 → 公历。"""
    if not 1 <= month <= 12:
        raise ValueError(f"农历月份须在 1-12，收到 {month}")
    if is_leap and leap_month(year) != month:
        raise ValueError(f"{year} 年闰月是 {leap_month(year) or '无'}，不是闰{month}月")
    dm = lunar_lite.lunar_month_days(year, month, is_leap)
    if not 1 <= day <= dm:
        raise ValueError(f"{year} 年{'闰' if is_leap else ''}{month}月只有 {dm} 天，收到 {day}")
    s = lunar_lite.lunar_to_solar(lunar_lite.LunarDate(year, month, day, is_leap))
    return date(s.year, s.month, s.day)


def s2l(d: date):
    """公历 → 农历，返回 (年, 月, 日, 是否闰月)。"""
    if d < _BASE_DATE or d > date(_MAX_YEAR, 12, 31):
        raise ValueError(f"日期 {d} 超出支持范围（{_BASE_DATE} 起）")
    r = lunar_lite.solar_to_lunar(d)
    return (r.year, r.month, r.day, bool(r.is_leap_month))


# 常用农历营销节点：名称 -> (农历月, 农历日, 公历年偏移)
#  偏移 -1 表示该节日虽在下一个农历年，却落在指定公历年（如腊八/小年）
#  除夕单独处理（农历腊月最后一天，= 次年春节前一天）
FESTIVALS = {
    "春节": (1, 1, 0),
    "元宵": (1, 15, 0),
    "龙抬头": (2, 2, 0),
    "端午": (5, 5, 0),
    "七夕": (7, 7, 0),
    "中元": (7, 15, 0),
    "中秋": (8, 15, 0),
    "重阳": (9, 9, 0),
    "腊八": (12, 8, -1),
    "小年": (12, 23, -1),
    "除夕": None,  # 特殊：春节前一天
}


def festival(name: str, solar_year: int) -> date:
    """某农历节日在指定公历年的公历日期。"""
    if name not in FESTIVALS:
        raise ValueError(f"未知节日：{name}。支持：{'、'.join(FESTIVALS)}")
    if name == "除夕":
        return l2s(solar_year, 1, 1) - timedelta(days=1)
    month, day, off = FESTIVALS[name]
    return l2s(solar_year + off, month, day)


def _cn(year, month, day, is_leap):
    return f"农历{year}年{'闰' if is_leap else ''}{month}月{day}日"


def _selftest() -> int:
    cases = [
        # 春节锚点
        ("2025 春节", l2s(2025, 1, 1), date(2025, 1, 29)),
        ("2024 春节", l2s(2024, 1, 1), date(2024, 2, 10)),
        ("2023 春节", l2s(2023, 1, 1), date(2023, 1, 22)),
        # 中秋锚点
        ("2025 中秋", l2s(2025, 8, 15), date(2025, 10, 6)),
        ("2024 中秋", l2s(2024, 8, 15), date(2024, 9, 17)),
        # 端午
        ("2025 端午", l2s(2025, 5, 5), date(2025, 5, 31)),
        # 闰月：2023 闰二月
        ("2023 闰二月初一", l2s(2023, 2, 1, True), date(2023, 3, 22)),
        # 历史与远期锚点（香港天文台年表）
        ("1933 六月初一", l2s(1933, 6, 1), date(1933, 7, 23)),
        ("1996 中秋", l2s(1996, 8, 15), date(1996, 9, 27)),
        ("2060 四月初一", l2s(2060, 4, 1), date(2060, 4, 30)),
        # festival helper
        ("festival 春节 2025", festival("春节", 2025), date(2025, 1, 29)),
        ("festival 中秋 2025", festival("中秋", 2025), date(2025, 10, 6)),
        ("festival 除夕 2025", festival("除夕", 2025), date(2025, 1, 28)),
        ("festival 腊八 2025", festival("腊八", 2025), date(2025, 1, 7)),
        # 往返一致性
        ("s2l(2025-01-29)", s2l(date(2025, 1, 29)), (2025, 1, 1, False)),
        ("s2l(2025-10-06)", s2l(date(2025, 10, 6)), (2025, 8, 15, False)),
        ("s2l(2023-03-22)", s2l(date(2023, 3, 22)), (2023, 2, 1, True)),
    ]
    ok = True
    for name, got, exp in cases:
        passed = got == exp
        ok = ok and passed
        print(f"[{'PASS' if passed else 'FAIL'}] {name}: got={got} exp={exp}")
    # 全域往返自测：2000-2050 每一天 s2l→l2s 复原
    d = date(2000, 1, 1)
    end = date(2050, 12, 31)
    rt_ok = True
    while d <= end:
        y, m, dd, lp = s2l(d)
        if l2s(y, m, dd, lp) != d:
            rt_ok = False
            print(f"[FAIL] roundtrip {d} -> {_cn(y, m, dd, lp)}")
            break
        d += timedelta(days=1)
    print(f"[{'PASS' if rt_ok else 'FAIL'}] 2000-2050 每日往返一致")
    ok = ok and rt_ok
    return 0 if ok else 1


def _out(obj, as_json):
    if as_json:
        print(json.dumps(obj, ensure_ascii=False, default=str))
    else:
        print(obj)


def main():
    p = argparse.ArgumentParser(
        description="农历 ↔ 公历换算（lunar-lite，1900-2100）",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=__doc__,
    )
    sub = p.add_subparsers(dest="cmd", required=True)

    pl = sub.add_parser("l2s", help="农历 → 公历")
    pl.add_argument("year", type=int)
    pl.add_argument("month", type=int)
    pl.add_argument("day", type=int)
    pl.add_argument("--leap", action="store_true", help="该月为闰月")
    pl.add_argument("--json", action="store_true")

    ps = sub.add_parser("s2l", help="公历 → 农历（YYYY-MM-DD）")
    ps.add_argument("date")
    ps.add_argument("--json", action="store_true")

    pf = sub.add_parser("festival", help="农历节日在指定公历年的日期")
    pf.add_argument("name", nargs="?", help="节日名，如 中秋")
    pf.add_argument("year", type=int, nargs="?", help="公历年")
    pf.add_argument("--list", action="store_true", help="列出支持的节日")
    pf.add_argument("--json", action="store_true")

    sub.add_parser("selftest", help="运行自测锚点")

    args = p.parse_args()

    try:
        if args.cmd == "selftest":
            sys.exit(_selftest())
        elif args.cmd == "l2s":
            d = l2s(args.year, args.month, args.day, args.leap)
            _out({"lunar": _cn(args.year, args.month, args.day, args.leap),
                  "solar": str(d), "weekday": d.isoweekday()}, args.json)
        elif args.cmd == "s2l":
            d = date.fromisoformat(args.date)
            y, m, dd, lp = s2l(d)
            _out({"solar": str(d), "lunar": _cn(y, m, dd, lp),
                  "year": y, "month": m, "day": dd, "is_leap": lp}, args.json)
        elif args.cmd == "festival":
            if args.list:
                _out({"festivals": list(FESTIVALS)}, args.json)
            elif args.name and args.year:
                d = festival(args.name, args.year)
                _out({"festival": args.name, "solar_year": args.year,
                      "solar": str(d), "weekday": d.isoweekday()}, args.json)
            else:
                sys.exit("用法：festival <节日名> <公历年>，或 festival --list")
    except ValueError as e:
        sys.exit(f"错误：{e}")


if __name__ == "__main__":
    main()
