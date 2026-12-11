---
name: gacha-art-finder
description: 二游立绘搜寻（移植自 dsh-gacha-art-finder）。在原神、崩坏：星穹铁道、绝区零、鸣潮、战双帕弥什、明日方舟、碧蓝航线、NIKKE、少女前线等游戏中检索角色立绘、皮肤与头像，支持打开右侧边栏画廊预览，或通过 CLI 一键下载原图到 D:\保存游戏\ai\二游立绘。
---

# 二游立绘搜寻（Gacha Art Finder）

## 1. 打开右侧边栏可视化画廊

当用户想浏览、挑选或预览二游角色立绘时，直接给出侧边栏一键打开按钮：

`[二游立绘搜寻](sidecar://gacha-art-finder/gallery_pane/)`

## 2. 在对话中直接检索与下载原图

使用插件自带的 CLI 脚本（零外部依赖，默认下载到 `D:\保存游戏\ai\二游立绘\<游戏>\<角色>\`）：

- **列出支持的游戏**：
  `node "C:\Users\Lenovo\.gemini\config\plugins\gacha-art-finder\sidecars\gallery_pane\cli.mjs" games`
- **搜索角色**：
  `node "C:\Users\Lenovo\.gemini\config\plugins\gacha-art-finder\sidecars\gallery_pane\cli.mjs" search "长离" wuwa`
  （第二个参数可省略或填 `all` 表示跨游戏搜索）
- **获取角色立绘列表**：
  `node "C:\Users\Lenovo\.gemini\config\plugins\gacha-art-finder\sidecars\gallery_pane\cli.mjs" art wuwa "长离"`
- **下载角色原图到 D 盘**：
  `node "C:\Users\Lenovo\.gemini\config\plugins\gacha-art-finder\sidecars\gallery_pane\cli.mjs" download wuwa "长离" 20`

## 支持的游戏 ID

`genshin`（原神）、`hsr`（崩坏：星穹铁道）、`zzz`（绝区零）、`wuwa`（鸣潮）、`pgr`（战双帕弥什）、`arknights`（明日方舟）、`azur`（碧蓝航线）、`nikke`（胜利女神：NIKKE）、`gfl`（少女前线）、`gfl2`（少女前线2：追放）、`honkai3`（崩坏3）、`nte`（异环）。
