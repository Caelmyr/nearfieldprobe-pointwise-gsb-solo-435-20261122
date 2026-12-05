# Register Ring 双路抵消 · 交接单（gsb_solo_435_2）

日期：2026-12-05　工单：Register Ring 双路抵消监听
工位：原 Register Ring 台（`index.html`，`away` 最近整数、半格离零）

## 1. 本班实际班次（已真实走钟并落记录）

- 装牌：量化策略 `away`（Nearest · ties away），初脉冲 **+2**（整数，工单范围 −8…8 内）。
- 原方式实际采到 **第 3 钟**后保存：`handover/milestone-clock3-trace.json`。
- 三钟实际寄存器（有号、回写值）：**第 1 钟 +2，第 2 钟 −2，第 3 钟 +2**
  （原始四倍量分别为 8、−6、+6；`quantize` 回写 2、−2、2）。
- 已用同一存档经 `load`/重放重开并从原实钟继续（见 `verification.json.reopenProof`）。

## 2. 下一班反相补偿（已由工作台选定并实际采用）

工单条件（可日常收紧，见页面工单输入与 `src/correction.mjs`）：

| 条件 | 本局值 |
|---|---|
| 修正钟上限 `maxClocks` | **4**（连续修正段，槽位可送 0） |
| 单钟补偿峰限 `maxPeak` | **2**（`|c| ≤ 2`） |
| 修正段补偿总和 | **必须 0**（采用方案 1 + (−2) + 1 = 0） |
| 修正段及后两个零输入见证钟寄存器 | `|r| ≤ 2`（实际最大绝对值 2） |
| 最后修正钟目标 | 恰好等于原不干预走法在同钟的**反号幅值** |
| 其后两个实走零输入钟 | 留住反相 |

工作台在全部 5 份合规方案中按支配规则筛选：3 份 4 钟、峰值 2 的方案
`[0,-1,2,-1]`、`[1,-2,1,0]`、`[1,0,1,-2]` 均被 `[1,-2,1]` 以「少占 1 钟且峰值不更高」支配，
**排除**。帕累托前沿只剩两份折中方案，工作台按「占钟最少优先」选定并实际走完：

### 采用方案 A（本包送声）：`[+1, −2, +1]`，占 3 个修正钟，单钟峰值 2

| 钟 | 实际输入（即整数补偿） | 原四倍精确量 | 舍入回写寄存器 | 说明 |
|---|---|---|---|---|
| 4 | **+1** | `4·1−3·2 = −2` | **−1** | 修正钟 1（第一次补偿，事后已保存 `milestone-after-first-comp.json` 并重开续走） |
| 5 | **−2** | `4·(−2)−3·(−1) = −5` | **−1** | 修正钟 2 |
| 6 | **+1** | `4·1−3·(−1) = +7` | **+2** | 最后修正钟：原走法同钟为 −2，反号目标 **+2**，恰好到达 |
| 7 | 0（原 Advance 手拨） | `−3·2 = −6` | **−2** | 零输入见证钟 1：原走法 k7=+2，反相留住 |
| 8 | 0（原 Advance 手拨） | `−3·(−2) = +6` | **+2** | 零输入见证钟 2：原走法 k8=−2，反相留住 |

送声 8 钟寄存器序列：`[+2, −2, +2, −1, −1, +2, −2, +2]`；
两个**实际见证钟范围 = 送声第 7、8 钟**，其 PCM 块为每帧 −4096、+4096（80 帧/钟，gain 2048）。

### 另一种合规走法（未采用，仅记账）：`[+1, −1, +1, −1]`，占 4 个修正钟，峰值 1

- 与采用方案相比：**多占 1 个修正钟（4 对 3）**，单钟补偿峰值由 **2 降到 1（少打 1 个峰值档）**。
- 轨迹寄存器 `[2,-2,2,-1,0,1,-2,2,-2]`（共 9 钟），见证钟为第 8、9 钟；
  其两见证块与接收台 8 钟原 WAV 的**本地第 6、7 钟**逐帧相加也全为 0（证据见 `verification.json.tradeoffAlternative`，
  方案文件 `alternative-peak1-plan.json` / `plan-report.json`）。该预排方案**未写入**已走记录。

收紧工单的实测：钟限收到 3、峰限保持 2 → 只剩采用方案 A；峰限收到 1、钟限保持 4 → 只剩折中方案 B；
钟限 3 且峰限 1 → 无合规方案（页面与工具均明确报不可行，不强行采用）。

## 3. 交接收台的文件（`handover/`）

| 文件 | 内容 |
|---|---|
| `register-ring-handover.json` | **可重开记录**（`register-ring@1` 信封）：仅含实际走过的 8 个钟的 log/samples（含 `comp` 标记），并携带 `workOrder`、完整 `plan`（候选、支配理由、采用项、修正/见证范围）。用本台「Open trace」或 `src/archive.mjs` 的 `load` 重放，逐钟校验回写一致。 |
| `register-ring-sender.wav` | **原规格送声 WAV**：单声道、8 kHz、PCM16、每钟 80 个相同样、gain 2048，共 8 钟 640 样。未在 WAV 上翻符号；反相全部由真实补偿经原流水线产生。 |
| `register-ring-clock.png` | **原钟图**：原生 26×4 PNG，由 `clockPlate(record.state)` 同像素编码；行 0 实际输入符号、行 1 有号寄存器符号（绿正/橙负/薰衣草零），无清钟行。接收台可用原「Check clock PNG」入口核对。 |
| `receiver-original-clock8.wav` | 接收台另采的同规格原 WAV（第二页面同样装 `away`、+2、**不干预**实采到第 8 钟），寄存器 `[2,-2,2,-2,2,-2,2,-2]`。 |
| `receiver-clock8.png` / `receiver-original-clock8-trace.json` | 接收台参考钟图与轨迹（备查）。 |
| `milestone-clock3-trace.json`、`milestone-clock3.wav`、`milestone-clock3.png` | 第一班采到第 3 钟的保存件。 |
| `milestone-after-first-comp.json` / `.png` | 第一次补偿（第 4 钟）后的保存重开里程碑；重开时记录为 4 个实钟、计划进度 1/3、下一补偿 −2。 |
| `plan-report.json`、`alternative-peak1-plan.json` | 全部合规枚举、支配/帕累托筛选与折中方案机器可读证据。 |
| `verification.json` | 上游核对与逐帧合线矩阵的完整证据。 |
| `browser-e2e/` | 真实 Chromium + Playwright 开两个页面走完上述流程的产物：两页面 UI 导出的送声/接收 WAV、钟图、两次保存记录、三张截图、零错误结果与 `BROWSER-E2E.md` 过程说明。 |

复现：`node --test`（41 项全过）；`npm run handover` 或
`npm run handover:staged`（分进程 baseline→plan→finish→receiver→verify）。

## 4. 接收台合线核对程序与实测结果（必须照做）

1. **真实打开两份 WAV**：用接收台页面「Receiving bench · frame-wise line merge」选择
   `register-ring-sender.wav` 与 `receiver-original-clock8.wav`（或用 `src/linecheck.mjs` 的 `parseWav`）。
   解析器严格校验 mono / 8000 Hz / PCM16；文件不齐（不足两个见证钟）报 WAIT，先补齐两实钟。
2. **上游核对仍要做**：打开 `register-ring-handover.json` 重放；送声 WAV 与记录逐字节一致
   （`senderWavByteMatchesRecord: true`）；原钟图像素核对 `Original clock evidence verified.`；
   接收台 WAV 与 +2 不干预 8 钟规范轨迹逐字节一致。
3. **指定本地对应送声第一见证钟的起点**：送声第一见证钟为记录所载 **第 7 钟**，
   从共同的「第 1 钟 = +2 初脉冲」计时约定，指定**本地起点 7**。
4. **6 / 7 起点复核（错一钟即重核）**：
   - 本地起点 **7**：送声见证 k7=−4096、k8=+4096（每帧）对本地 k7=+4096、k8=−4096 →
     **两钟共 160 帧逐帧相加全部为 0，max|sum| = 0 → 允许合线**。
   - 本地起点 **6**（错一钟）：对本地 k6=−4096、k7=+4096 → 160 帧全部非零，
     每块 max|sum| = **8192** → 不合线，应把起点改回 7 重新核。
   - 页面「Run 6 / 7 / record matrix」与 `verification.json.mergeMatrixAdopted` 留存同一结果。
5. 附注：该 2 钟交替块序列在纯 PCM 层面存在 2 钟周期别名（起点 1/3/5/7 均可凑零），
   因此**钟图、记录范围与上游时钟核对确定序数对应，逐帧零和作为物理合线闸门**，二者缺一不可；
   本单按记录指定起点 7 合线。若改用未采用的峰值 1 折中方案，则对应起点为本地 6（同样 160 帧全零）。

## 5. 原入口保留确认

手拨「Advance sample clock」、「Clear register」（本单未使用清反馈）、「Listen to actual samples」、
「Check clock PNG」、「Check WAV」、WAV/Clock PNG/CSV/Clip 导出、Save/Open trace 均保持原行为；
基线 30 项测试与新增 11 项测试共 41 项全部通过。
