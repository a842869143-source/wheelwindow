<p align="center">
  <a href="https://a842869143-source.github.io/wheelwindow/files.html?lang=zh#spacy-3.8.14">
    <picture>
      <source media="(max-width: 680px) and (prefers-color-scheme: dark), (min-width: 768px) and (max-width: 940px) and (prefers-color-scheme: dark)" srcset="https://a842869143-source.github.io/wheelwindow/images/cover-zh-dark-small.webp?v=5">
      <source media="(max-width: 680px), (min-width: 768px) and (max-width: 940px)" srcset="https://a842869143-source.github.io/wheelwindow/images/cover-zh-light-small.webp?v=5">
      <source media="(prefers-color-scheme: dark)" srcset="https://a842869143-source.github.io/wheelwindow/images/cover-zh-dark.webp?v=5">
      <img src="https://a842869143-source.github.io/wheelwindow/images/cover-zh-light.webp?v=5" width="100%" alt="WheelWindow 核对 spaCy 3.8.14 的发行文件。GitHub 40 份，PyPI 30 份。打开逐项查看。">
    </picture>
  </a>
</p>

<p align="center">
  <a href="https://a842869143-source.github.io/wheelwindow/files.html?lang=zh&amp;check=1">核对我的文件</a> &ensp; <a href="https://a842869143-source.github.io/wheelwindow/trials.html?lang=zh&amp;compare=1">版本对比</a> &ensp; <a href="https://a842869143-source.github.io/wheelwindow/?lang=zh&amp;check=1">上传回放</a> &ensp; <a href="#quickstart">安装</a> &ensp; <a href="docs/action.md">Actions</a> &ensp; <a href="README.md">English</a>
</p>

WheelWindow 帮 Python 项目维护者核对发布前后的文件。先查 `dist/` 里少了哪些 wheel，再看它们何时到达 PyPI，以及 GitHub 上的同名文件是否有相同的 SHA-256。

### 打开这三个版本，看看差异在哪

| 保存的案例 | GitHub 文件数 | PyPI 文件数 | 发现 |
| --- | ---: | ---: | --- |
| [spaCy 3.8.14](https://a842869143-source.github.io/wheelwindow/files.html?lang=zh#spacy-3.8.14) | 40 | 30 | 9 个 wheel 和 1 个源码包只出现在 GitHub 上。 |
| [lxml 6.2.1](https://a842869143-source.github.io/wheelwindow/files.html?lang=zh#lxml-6.2.1) | 164 | 164 | CPython 3.10 的 Linux i686 wheel 文件名相同，SHA-256 不同。 |
| [spaCy 3.8.16](https://a842869143-source.github.io/wheelwindow/files.html?lang=zh#spacy-3.8.16) | 40 | 40 | 所有文件名和 SHA-256 都一致。 |

点击版本可查看 2026 年 12 月 30 日保存的[公开记录](docs/channels.md)。点击「重新核对」可查询两站的最新清单。选择「导出 → 离线 HTML 报告」就可以把能搜索、能查看详情的结果发给同事。浏览器只读取元数据，不下载或运行安装包。

<a id="quickstart"></a>

## 快速开始

[粘贴 GitHub Release 链接和 PyPI 版本](https://a842869143-source.github.io/wheelwindow/files.html?lang=zh&check=1)，就能在浏览器里核对公开的发行文件。使用命令行时，请在 Python 3.10 或更高版本的虚拟环境中安装。运行时只依赖 [packaging](https://packaging.pypa.io/en/stable/)。

```sh
python -m pip install https://github.com/a842869143-source/wheelwindow/releases/download/v0.5.0/wheelwindow-0.5.0-py3-none-any.whl
wheelwindow demo files --html files.html
```

离线打开 `files.html`，搜索 `cp314`，选中一个文件，就可以复制包含核对依据的说明。运行 `wheelwindow demo digest` 可查看 lxml 的摘要差异，`wheelwindow demo synced` 可查看完全一致的案例。

[发布文件和校验值](https://github.com/a842869143-source/wheelwindow/releases/tag/v0.5.0) · [六个离线上传回放](https://github.com/a842869143-source/wheelwindow/releases/download/v0.5.0/WheelWindow-offline.html)

### 核对实时清单

```sh
wheelwindow reconcile pypi:spacy==3.8.14 --github explosion/spaCy --tag release-v3.8.14 --html files.html
```

保存案例时，这条命令返回 **1**。两站文件有差异、同名文件缺少摘要或 PyPI 文件已撤回，都会提示复核。报告中会列出涉及的文件。可以[保存两份快照](docs/channels.md#save-the-evidence-once)离线重查，或按完整文件名[允许特定文件只在 GitHub 分发](docs/channels.md#allow-an-intentional-difference)。

## 是上传晚了，还是一直缺文件？

<p align="center">
  <a href="https://a842869143-source.github.io/wheelwindow/trials.html?lang=zh#cargo-xwin">
    <picture>
      <source media="(prefers-reduced-motion: no-preference) and (max-width: 680px) and (prefers-color-scheme: dark), (prefers-reduced-motion: no-preference) and (min-width: 768px) and (max-width: 940px) and (prefers-color-scheme: dark)" srcset="https://a842869143-source.github.io/wheelwindow/images/timeline-zh-dark-small.svg">
      <source media="(prefers-reduced-motion: no-preference) and (max-width: 680px), (prefers-reduced-motion: no-preference) and (min-width: 768px) and (max-width: 940px)" srcset="https://a842869143-source.github.io/wheelwindow/images/timeline-zh-light-small.svg">
      <source media="(max-width: 680px) and (prefers-color-scheme: dark), (min-width: 768px) and (max-width: 940px) and (prefers-color-scheme: dark)" srcset="https://a842869143-source.github.io/wheelwindow/images/coverage-zh-dark-small.svg">
      <source media="(max-width: 680px), (min-width: 768px) and (max-width: 940px)" srcset="https://a842869143-source.github.io/wheelwindow/images/coverage-zh-light-small.svg">
      <source media="(prefers-reduced-motion: no-preference) and (prefers-color-scheme: dark)" srcset="https://a842869143-source.github.io/wheelwindow/images/timeline-zh-dark.svg">
      <source media="(prefers-reduced-motion: no-preference)" srcset="https://a842869143-source.github.io/wheelwindow/images/timeline-zh-light.svg">
      <source media="(prefers-color-scheme: dark)" srcset="https://a842869143-source.github.io/wheelwindow/images/coverage-zh-dark.svg">
      <img src="https://a842869143-source.github.io/wheelwindow/images/coverage-zh-light.svg" width="100%" alt="cargo-xwin 在八个 CPython 3.12 环境中的记录。0.22.0 一小时内从 3 项增至 8 项，0.24.1 和 0.24.2 一直是 5 项，0.25.0 恢复到 8 项。点击对比六个版本。">
    </picture>
  </a>
</p>

cargo-xwin 的 [0.22.0](https://a842869143-source.github.io/wheelwindow/trials.html?lang=zh&after=2703&wait=1&v=0.22.0&target=3.12%40win_amd64#cargo-xwin) 在 5 分钟内匹配了 **3/8** 个环境，等到 45 分 03 秒便能全部配齐。0.24.1 和 0.24.2 却都停在 **5/8**。用上一次配齐的版本作基准，可以直接看到[缺失的三个环境](https://a842869143-source.github.io/wheelwindow/trials.html?lang=zh&base=0.23.1&head=0.24.2&changed=1#cargo-xwin)。

在[版本对比](https://a842869143-source.github.io/wheelwindow/trials.html?lang=zh&compare=1)中，可以自选 Python 版本和平台，只看有缺口或延迟的环境，导出时仍保留完整矩阵。在[上传回放](https://a842869143-source.github.io/wheelwindow/?lang=zh&check=1)中，可以跳到所选环境首次匹配的时间。

## 检查自己的发行版

把同一版本的 wheel 放在 `dist/` 目录下，不设子目录。可以先检查 Windows x64 上的 Python 3.12，再换成自己项目支持的环境。

```sh
wheelwindow check dist/ --target 3.12@win_amd64 --offline
```

<details>
<summary><strong>用同一份清单对比六个版本</strong></summary>

从一个已知完整的版本生成清单，核对 `wheels.txt` 后纳入版本控制。如果每次都从当前构建重新生成，缺少的环境也会从清单里消失。

```sh
wheelwindow plan pypi:cargo-xwin==0.23.1 --python 3.12 -o wheels.txt
wheelwindow history pypi:cargo-xwin --versions 0.22.0 0.23.0 0.23.1 0.24.1 0.24.2 0.25.0 --targets wheels.txt --html history.html
```

打开 `history.html` 或[查看保存的实测样例](https://a842869143-source.github.io/wheelwindow/trials.html?lang=zh#cargo-xwin)。点选单元格查看最早匹配的文件，从「5 分钟」切换到「全部上传」就能区分晚到和缺失。将 `--versions` 和后面的版本列表替换为 `--last 6`，可查看最近六个稳定版。

</details>

<details>
<summary><strong>查同一版本有没有补传或撤回文件</strong></summary>

如果锁定依赖后上游才补传 wheel，原来的锁文件可能没有对应记录。可以在锁定时保存快照，稍后和同一版本的 PyPI 清单核对。

```sh
wheelwindow snapshot pypi:pandas==2.2.3 -o before.json
wheelwindow changes before.json pypi:pandas==2.2.3 --markdown changes.md
```

已有两份快照时，运行 `wheelwindow changes before.json after.json --offline`。退出码 **0** 表示清单一致，**1** 表示文件名或跟踪字段有变化，**2** 表示检查未能完成。加上 `--json changes.json` 可保存变动前后的记录。

网页查询后，点选一个版本，从「文件与导出」保存快照。下次查询同一版本时，选择「对比已有快照」。旧文件只在本页读取。

</details>

<details>
<summary><strong>核对上传到 PyPI 的文件</strong></summary>

上传前保存构建清单，并使用自己项目核对过的环境列表。

```sh
wheelwindow snapshot dist/ --offline -o built.json
wheelwindow check built.json --targets wheels.txt --offline
```

按原有流程发布后，运行下面的命令。它会从构建清单读取包名和准确版本。

```sh
wheelwindow check pypi:from-build --built built.json --targets wheels.txt --html after.html
```

如果构建清单中缺少文件，先检查构建和文件汇总流程。如果清单中有文件、PyPI 上却没有，优先排查上传过程。`--built` 还会检查多出的文件、SHA-256 摘要、Python 版本要求和撤回标记。

</details>

## GitHub Actions

收齐文件后，先在独立的只读任务里试用。把下方环境替换成自己的支持范围。`warn` 模式会在任务摘要中列出未通过的检查，并输出 `passed=false`。输入错误和运行错误仍会让步骤失败。

```yaml
- name: Check assembled wheels
  id: wheels
  uses: a842869143-source/wheelwindow@v0.5.0
  with:
    mode: warn
    source: dist/
    targets: |
      3.12@manylinux_2_28_aarch64
      3.13@win_amd64
```

[手动试跑示例](examples/trial.yml) · [跨任务传递清单](docs/action.md) · [检查文件大小与存储余量](docs/method.md#upload-budgets) · [按项目查看接入建议](docs/pilots.md)

<details>
<summary><strong>发布后，同时检查环境覆盖和两站文件</strong></summary>

下面这个例子里，指定的环境能匹配，文件摘要却有差异。查看 `check-passed` 和 `reconciled` 可分别判断两项结果。`passed` 表示整体是否通过。

```yaml
- uses: a842869143-source/wheelwindow@v0.5.0
  with:
    source: 'pypi:lxml==6.2.1'
    targets: '3.10@manylinux_2_28_i686'
    github-repository: lxml/lxml
    github-tag: lxml-6.2.1
    mode: warn
```

如需等待 PyPI 收齐文件，可选用 [`wait-seconds`](docs/action.md#wait-for-an-upload-or-inspect-a-past-cutoff)，默认不等待。建议在发布任务之后运行一次，避免每个平台重复查询。

</details>

## 其他实测案例

| 项目 | 从文件记录能看出什么 |
| --- | --- |
| [pandas 2.2.3](https://a842869143-source.github.io/wheelwindow/?lang=zh#delay) | 从首个文件上传到 CPython 3.12 的 Linux ARM64 wheel 出现，隔了 5 小时 53 分钟。 |
| [SedonaDB](https://a842869143-source.github.io/wheelwindow/trials.html?lang=zh#sedonadb) | 两个版本各有 35 个文件，原来有匹配的 8 个环境却失去了匹配。 |
| [sgp4](https://a842869143-source.github.io/wheelwindow/trials.html?lang=zh#sgp4) | 一个标着 `cp311-abi3` 的 wheel 也能匹配普通版 CPython 3.14。 |

案例来自公开元数据，不代表相关项目已接入或推荐 WheelWindow。检查依据包括兼容标签、`Requires-Python`、上传时间和快照中的撤回标记。能否安装、解析依赖或加载本地库需要另行验证。已删除的文件和过去的撤回状态无法还原。

[查看检查方法](docs/method.md) · [复现 40 个项目的对照](study/README.md)

<details>
<summary><strong>检查策略、退出码和指定环境</strong></summary>

- 指定环境时默认使用 `require`，要求全部匹配。`3.12` 按 `3.12.0` 处理。可写 `3.12.8@win_amd64` 指定补丁版本，`3.14t` 表示自由线程版。
- 只提供基线时使用 `preserve`，基线至少要有一个匹配，原来的匹配不能减少。两者都没指定时，`any` 只要求有一个匹配。需要源码包时加 `--require-sdist`。
- `check` 返回 **0** 表示通过，**1** 表示未通过，**2** 表示输入或运行错误。`history` 用于观察趋势。`demo` 成功复现预期结果时返回 0，包括预期未通过的案例。
- 在目标机器运行 `wheelwindow host -o host.json`，核对文件内容后再分享。维护者可运行 `wheelwindow check pypi:pandas==2.2.3 --host host.json`。只检查本机用 `--target local`。

</details>

[案例出处](docs/cases.md) · [贡献指南](CONTRIBUTING.md) · [隐私说明](SECURITY.md) · [更新记录](CHANGELOG.md) · [MIT 许可](LICENSE)
