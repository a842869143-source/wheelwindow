# WheelWindow

**用户升级后突然需要本地编译。是没构建、没传上去，还是他安装时文件还没到？**

[直接查询 PyPI](https://a842869143-source.github.io/wheelwindow/?lang=zh) · [English](README.md) · [下载单文件离线演示](https://github.com/a842869143-source/wheelwindow/releases/download/v0.1.0/WheelWindow-offline.html) · [GitHub 发行版](https://github.com/a842869143-source/wheelwindow/releases/tag/v0.1.0)

以 pandas 2.2.3 为例。首个现存文件上传 5 分钟后，Linux x86-64 已有 Python 3.12 可用的 wheel。ARM64 对应的文件要到首个文件上传后约 **5 小时 53 分 21 秒** 才出现。事后再查，两个文件都在，很容易错过这段时间差。[打开回放](https://a842869143-source.github.io/wheelwindow/?lang=zh#delay) · [查看 PyPI 原始记录](https://pypi.org/pypi/pandas/2.2.3/json)

[![用时间轴查看 pandas 2.2.3 的八个 Linux 环境](docs/images/replay-zh.png)](https://a842869143-source.github.io/wheelwindow/?lang=zh#delay)

wheel 是 Python 的预构建安装包。WheelWindow 为维护者核对三份文件清单，帮助判断从哪一步查起。

| 手里的证据 | 可以回答的问题 |
| --- | --- |
| 上一版发行文件 | 旧版支持的哪些环境，在新版找不到匹配文件？ |
| 本次打包完成的 `dist/` | 发布前是不是就漏了某种系统、架构或 Python 版本？ |
| PyPI 上实际出现的文件 | 上传后有没有文件缺失、内容变化、撤回，或者用户尝试安装时还没上传？ |

缺少构建清单时，工具会保留原因上的不确定性。它不会代你发布包，也不安装被检查的软件。

## 先体验一次

打开[在线版](https://a842869143-source.github.io/wheelwindow/?lang=zh)，选择「查询 PyPI」，输入公开项目名与准确版本。也可以打开以下历史记录，拖动滑块，点选平台，复制一段可以放进 Issue 的说明。网页预览按选定的 Python 版本检查 9 个平台。

| 离线命令 | 能看到什么 |
| --- | --- |
| [`wheelwindow demo delay`](https://a842869143-source.github.io/wheelwindow/?lang=zh#delay) | pandas 发布 5 分钟时 4 个环境匹配，拖到最后变为 8 个。 |
| [`wheelwindow demo partial`](https://a842869143-source.github.io/wheelwindow/?lang=zh#partial) | RapidFuzz 3.14.4 的上传中断。为了查看上传结构，计入已撤回文件后 8 个环境中有 3 个匹配。 |
| [`wheelwindow demo recovery`](https://a842869143-source.github.io/wheelwindow/?lang=zh#recovery) | 3.14.5 恢复了所选的 8 个环境。 |
| [`wheelwindow demo arm`](https://a842869143-source.github.io/wheelwindow/?lang=zh#arm) | Autobahn 的一个 ARM64 文件支持自由线程版 Python 3.14，普通版没有匹配。 |
| [`wheelwindow demo floor`](https://a842869143-source.github.io/wheelwindow/?lang=zh#floor) | PyArrow 的文件变多了，部分较早的 macOS 系统却失去了匹配项。 |

[案例出处与复核方法](docs/cases.md)。这些项目仅用作公开数据样例，不代表它们在使用本工具。

## 本地安装和检查

推荐在 Python 3.10 或以上版本的虚拟环境里安装。运行时只依赖 `packaging`。

```sh
python -m pip install https://github.com/a842869143-source/wheelwindow/releases/download/v0.1.0/wheelwindow-0.1.0-py3-none-any.whl
wheelwindow demo delay --html delay.html
```

双击 `delay.html` 即可离线回放。想复核一个真实时刻，可以运行以下命令。

```sh
wheelwindow check pypi:pandas==2.2.3 --target 3.12@manylinux_2_28_aarch64 --after 300 --html arm.html
```

根据保存的文件记录，这次检查应返回 1，原因是对应 wheel 在 300 秒之后才上传。指定确切时刻可改用 `--at 2024-09-20T13:13:42Z`。

### 接入自己的发布流程

把下面的 `widget` 和版本换成你的包。将一个版本的发行文件汇总到同一层 `dist/`，在上传之前执行以下两步。

```sh
wheelwindow snapshot dist/ --offline -o built.json
wheelwindow check built.json --base pypi:widget==1.3.0 --require-sdist --html before.html
```

按原有流程发布，随后用刚才保存的清单核对 PyPI。

```sh
wheelwindow check pypi:widget==1.4.0 --base pypi:widget==1.3.0 --built built.json --json after.json --markdown summary.md --html after.html
```

即使平台覆盖数没有变化，`--built` 仍会检查多出的文件、缺失文件、SHA-256 不同、wheel 的 Python 版本条件变化和撤回标记。需要完全离线时，用本地目录或保存的快照替换所有 `pypi:` 参数，再加 `--offline`。

### 在另一台机器上复核用户环境

```sh
wheelwindow host -o target.json
wheelwindow check pypi:pandas==2.2.3 --host target.json
```

第一条在目标机器运行，导出 Python 版本和安装器标签。检查内容后再分享这个文件。第二条可以在维护者自己的机器上运行。仅检查本机可用 `--target local`。支持多个 `--target` 或 `--targets targets.txt`。[目标文件示例](examples/targets.txt)

### GitHub Actions

在收齐发行文件后添加检查步骤。运行环境需提供 Python 3.10 以上、pip 和 Bash。用于正式发布时建议把版本标签固定到核对过的完整提交哈希。

```yaml
- name: Check assembled wheels
  id: wheels
  uses: a842869143-source/wheelwindow@v0.1.0
  with:
    source: dist/
    targets: |
      3.12@manylinux_2_28_aarch64
      3.13@win_amd64
    require-sdist: 'true'
```

Action 会生成任务摘要，并输出清单、网页和 JSON 的路径。[两阶段检查示例](docs/action.md)

## 怎样理解通过与失败

- 指定目标时默认所有目标都要匹配。`3.12` 按 `3.12.0` 处理，可写 `3.12.8`。`3.14t` 表示自由线程版。
- 只给基线时，默认要求基线有匹配且原有覆盖不减少。工具还会从参考 wheel 标签补充较早的系统版本。计划停止支持的目标可以通过维护一份明确的目标列表来处理。
- 两者都没指定时，只要求至少有一个匹配环境。这个模式适合快速浏览。发布流程建议写明承诺支持的环境。
- `check` 返回 0 表示通过，1 表示未通过，2 表示输入或执行错误。`demo` 成功复现预期故障也会返回 0。

工具只核对标签和 Python 版本条件。依赖是否可解、二进制能否加载、源码包能否编译仍要另测。回放沿用快照中的撤回状态，无法还原已经删除的文件、历史撤回时间和镜像延迟。公开查询只访问 PyPI。导入本地报告时文件留在浏览器里。

[检查方法](docs/method.md) · [贡献说明](CONTRIBUTING.md) · [隐私边界](SECURITY.md) · [MIT 许可](LICENSE)
