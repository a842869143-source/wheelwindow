# Find a matching release

[Explore the saved Windows example](https://a842869143-source.github.io/wheelwindow/trials.html?lang=en&finder=1&target=3.12%40win_amd64#cargo-xwin) · [查看中文示例](https://a842869143-source.github.io/wheelwindow/trials.html?lang=zh&finder=1&target=3.12%40win_amd64#cargo-xwin)

Open **Latest in selection** below the coverage matrix. Pick a target to see the highest selected version with a matching file by the current cutoff. **All targets** requires one version that covers the entire list, including the source archive if requested. Filtering the matrix leaves that list intact.

In the saved cargo-xwin example, CPython 3.12 on Windows x64 matched in 0.23.1. Both 0.24.1 and 0.24.2 lacked a matching wheel in the snapshot. The next selected match was 0.25.0. Click any point in the gap to inspect the corresponding cell. Select the common match to see the file that completed that version.

| Question | Where to look |
|---|---|
| Would a longer wait change the answer? | Compare the cutoff and all-uploads columns. When the answers agree, the second column shows the elapsed time to the match. |
| Did a file arrive late? | Open an **Arrived later** version. The file panel offers the first whole-second wait that includes the upload. |
| Did a target lose coverage? | Check the last gap, the previous match, and the first subsequent match. A target without a prior match may be newly covered. |
| What if a file was withdrawn? | Inspect **Yanked** separately. A withdrawn match breaks a gap and cannot establish recovery. Current yank flags apply across the snapshot. |

## Reproduce from the repository

This command keeps the input columns in reverse order. The version finder still reads them in [PEP 440 order](https://packaging.python.org/en/latest/specifications/version-specifiers/#summary-of-permitted-suffixes-and-relative-ordering).

```sh
wheelwindow history src/wheelwindow/samples/cargo-xwin-0.25.0.json src/wheelwindow/samples/cargo-xwin-0.24.2.json src/wheelwindow/samples/cargo-xwin-0.23.1.json --offline --target 3.12@win_amd64 --after 300 --json history.json --markdown history.md --html history.html
```

Here the selected gap contains only 0.24.2. Adding the 0.24.1 snapshot moves its start to 0.24.1. No inference is made about omitted versions. Use `history pypi:PROJECT --last 6` with your targets to query recent stable releases, or `--versions` for an explicit selection including pre-releases.

## Read the result

`wheelwindow.history/v1` adds `version_choice`. Existing `rows` retain their input order.

| Field | Meaning |
|---|---|
| `versions` | Selected versions in ascending PEP 440 order. Upload dates do not order this list. |
| `common.latest` | Highest selected version meeting every requirement by the cutoff, or `null`. |
| `common.latest_all_uploads` | Same check using every upload visible in the snapshot. |
| `targets[label]` | The two latest fields for one target. The optional source archive uses `sdist`. |
| `targets[label].last_gap` | Most recent run of consecutive selected versions without a match across all uploads, or `null`. It records `first`, `last`, `count`, `previous_match` and `recovered_at`. Either neighboring match can be `null`. |
| `targets[label].late` and `targets[label].yanked` | Selected versions that matched only after the cutoff or had a withdrawn match. A fully withdrawn release counts as yanked for every target. |

The cutoff is relative to each version's first listed upload. A late file can close a gap while missing the cutoff. These checks describe file coverage only. They cannot establish project support policy, dependency resolution, successful installation, or upgrade safety.

## 中文速览

在矩阵下方展开 **所选版本中的最新匹配**，选择目标即可查看当前等待时间内的最高匹配版本。**全部目标** 要求同一版本满足完整清单，包括勾选的源码包。版本不同的情况下会并列展示计入全部上传后的结果。若两者一致，右侧显示实际匹配耗时。

缺口按所选版本的 PEP 440 顺序统计。晚到的文件可以结束缺口，已撤回的文件单列。点选缺口起点、末版或首次恢复的版本即可核对原始文件证据。未选择的版本不参与判断。结果仅描述快照中的文件覆盖情况，仍需另行验证依赖、安装和升级风险。
