<p align="center">
  <a href="https://a842869143-source.github.io/wheelwindow/trials.html?lang=zh">
    <picture>
      <source media="(max-width: 640px) and (prefers-color-scheme: dark)" srcset="docs/images/cover-zh-dark-small.webp">
      <source media="(max-width: 640px)" srcset="docs/images/cover-zh-light-small.webp">
      <source media="(prefers-color-scheme: dark)" srcset="docs/images/cover-zh-dark.webp">
      <img src="docs/images/cover-zh-light.webp" width="100%" alt="WheelWindow · 发布前，找出缺失的 Python wheel">
    </picture>
  </a>
</p>

<p align="center">
  <a href="https://a842869143-source.github.io/wheelwindow/?lang=zh&amp;check=1"><strong>查询&nbsp;PyPI</strong></a>&nbsp;·&nbsp;<a href="https://a842869143-source.github.io/wheelwindow/trials.html?lang=zh"><strong>14&nbsp;个项目</strong></a>&nbsp;·&nbsp;<a href="#quickstart"><strong>快速开始</strong></a> &emsp;
  <a href="docs/action.md"><strong>GitHub&nbsp;Actions</strong></a>&nbsp;·&nbsp;<a href="https://github.com/a842869143-source/wheelwindow/releases/tag/v0.3.0"><strong>v0.3.0</strong></a>&nbsp;·&nbsp;<a href="README.md"><strong>English</strong></a>
</p>

用户升级 Python 包后，原本可以直接安装的环境突然要本地编译。WheelWindow 帮你核对构建目录和 PyPI 文件，查清哪些环境缺少预构建包、哪些文件晚到了，以及上传前后文件内容是否一致。

**如果上一版也漏了同样的文件呢？** 只对比 cargo-xwin 0.24.2 和 0.24.1，检查会通过。用同一份清单检查这两版，就能看见 Windows x64、Windows x86 和 Linux ARMv7 都缺少匹配文件。到 0.25.0，八个环境重新全部匹配。

<p align="center">
  <a href="https://a842869143-source.github.io/wheelwindow/trials.html?lang=zh#cargo-xwin">
    <picture>
      <source media="(max-width: 640px) and (prefers-color-scheme: dark)" srcset="docs/images/matrix-zh-dark-small.webp">
      <source media="(max-width: 640px)" srcset="docs/images/matrix-zh-light-small.webp">
      <source media="(prefers-color-scheme: dark)" srcset="docs/images/matrix-zh-dark.webp">
      <img src="docs/images/matrix-zh-light.webp" width="100%" alt="cargo-xwin 在 Python 3.12 上的六个版本。五分钟时分别匹配 3、3、8、5、5 和 8 个环境。0.22.0 另有五项约在 45 分钟时补齐。">
    </picture>
  </a>
</p>

[打开实测图](https://a842869143-source.github.io/wheelwindow/trials.html?lang=zh#cargo-xwin)，把「5 分钟」切换到「全部上传」。0.22.0 的五个橙色格子会变绿，0.24.1 和 0.24.2 的缺口依然存在。点选单元格，就能分享精确到版本、环境和时刻的链接。文件详情里的圆环跟随选中的版本变化，每一段代表一项检查。

<a id="quickstart"></a>

## 快速开始

推荐在 Python 3.10 及以上版本的虚拟环境里安装。发行包见 [GitHub Releases](https://github.com/a842869143-source/wheelwindow/releases/tag/v0.3.0)，运行时只依赖 [packaging](https://packaging.pypa.io/en/stable/)。

```sh
python -m pip install https://github.com/a842869143-source/wheelwindow/releases/download/v0.3.0/wheelwindow-0.3.0-py3-none-any.whl
wheelwindow demo repeat --html replay.html
```

用浏览器打开 `replay.html`，按播放键可逐个回放上传事件，拖动滑块可停在任意一次上传。原始检查结果保留在图表下方。也可以跳过安装，[直接下载含六个案例的离线网页](https://github.com/a842869143-source/wheelwindow/releases/download/v0.3.0/WheelWindow-offline.html)。

### 用同一份清单检查多个版本

选一个确认可用的版本，生成环境清单。人工核对后把它放进版本库。如果每次都从新构建重新生成，缺失的环境也会从检查清单里消失。

```sh
wheelwindow plan pypi:cargo-xwin==0.23.1 --python 3.12 -o wheels.txt
wheelwindow history pypi:cargo-xwin --versions 0.22.0 0.23.0 0.23.1 0.24.1 0.24.2 0.25.0 --targets wheels.txt --html history.html
```

打开 **`history.html`** 就能离线查看同款对照图，点选单元格可复制依据。把 `--versions` 和版本列表换成 `--last 6`，可以查看最近六个稳定版本。需要让 CI 决定是否放行时用 `check`。

### 核对自己的构建和发布

把同一版本的所有发行文件汇总到一层 `dist/` 目录，使用自己项目的 `wheels.txt`。在**上传前**保存构建清单。

```sh
wheelwindow snapshot dist/ --offline -o built.json
wheelwindow check built.json --targets wheels.txt --offline
```

按原有流程发布。下面的命令从构建清单读取准确的包名和版本，再核对 PyPI。

```sh
wheelwindow check pypi:from-build --built built.json --targets wheels.txt --html after.html
```

如果构建目录里已经缺少某个环境，先检查构建任务和文件汇总步骤。若构建清单中有文件、PyPI 上却没有，优先排查上传。即使匹配数量相同，`--built` 也能发现文件增减、SHA-256 不同、wheel 的 Python 版本要求变化和文件撤回。

## GitHub Actions

收齐文件后，先在独立的只读任务里试用。把下方环境替换成自己的支持范围。`warn` 模式会在任务摘要中列出未通过的检查，并输出 `passed=false`。输入错误和运行错误仍会让步骤失败。

```yaml
- name: Check assembled wheels
  id: wheels
  uses: a842869143-source/wheelwindow@v0.3.0
  with:
    mode: warn
    source: dist/
    targets: |
      3.12@manylinux_2_28_aarch64
      3.13@win_amd64
```

[手动试跑示例](examples/trial.yml) · [跨任务传递清单](docs/action.md) · [检查文件大小与存储余量](docs/method.md#upload-budgets) · [按项目查看接入建议](docs/pilots.md)

## 还有哪些容易看走眼的情况？

| 问题 | 查看文件依据 |
| --- | --- |
| 缺少的 wheel 是不是晚到了？ | [pandas 2.2.3](https://a842869143-source.github.io/wheelwindow/?lang=zh#delay) 发布五分钟时，八个 Linux 环境里有四个匹配。Python 3.12 的 ARM64 文件晚了 5 小时 53 分。 |
| 文件数量不变，支持范围就没变吗？ | [SedonaDB](https://a842869143-source.github.io/wheelwindow/trials.html?lang=zh#sedonadb) 两版都有 35 个文件，原来有匹配的八个环境失去了匹配。 |
| 文件名里没有 cp314，还能匹配 Python 3.14 吗？ | [sgp4](https://a842869143-source.github.io/wheelwindow/trials.html?lang=zh#sgp4) 的 `cp311-abi3` 文件可匹配普通版 CPython 3.14。 |

以上使用公开元数据，列举项目不代表对方已接入或推荐 WheelWindow。检查依据包括兼容标签、`Requires-Python`、上传时间和快照中的撤回标记。依赖能否解析、二进制能否加载、源码能否编译仍要另测。已删除的文件和历史撤回状态无法还原。[查看方法](docs/method.md) · [复现 40 个项目的对照](study/README.md)

<details>
<summary><strong>检查策略、退出码和指定环境</strong></summary>

- 指定环境时默认使用 `require`，要求全部匹配。`3.12` 按 `3.12.0` 处理。可写 `3.12.8@win_amd64` 指定补丁版本，`3.14t` 表示自由线程版。
- 只提供基线时使用 `preserve`，基线至少要有一个匹配，原来的匹配不能减少。两者都没指定时，`any` 只要求有一个匹配。需要源码包时加 `--require-sdist`。
- `check` 返回 **0** 表示通过，**1** 表示未通过，**2** 表示输入或运行错误。`history` 用于观察趋势。`demo` 成功复现预期结果时返回 0，包括预期未通过的案例。
- 在目标机器运行 `wheelwindow host -o host.json`，核对文件内容后再分享。维护者可运行 `wheelwindow check pypi:pandas==2.2.3 --host host.json`。只检查本机用 `--target local`。

</details>

[案例出处](docs/cases.md) · [贡献指南](CONTRIBUTING.md) · [隐私说明](SECURITY.md) · [更新记录](CHANGELOG.md) · [MIT 许可](LICENSE)
