# 资料整理与 Skill 使用指南

这份文档说明如何把链接、论文、在线工具、产品资讯和主题材料整理进个人主页仓库。

## 日常入口

### 收录一下

使用 `intel-intake`。给出链接、项目名或指向当前讨论的材料即可。默认记下公开进展和证据。同一次发布的论文、仓库与演示可以放在同一条记录下。写独立文章时再用后面的专用流程。

| 文件 | 维护内容 |
| --- | --- |
| `data/intel/updates.yaml` | 一次变化写一条，区分事件日和收录日，保留多个来源。 |
| `data/intel/projects.yaml` | 项目名称、所有版本共有的标签、已有文章或综述链接的归属。 |
| `data/intel/tags.yaml` | 稳定标识、显示名、别名和需要补标的旧条目。 |
| `data/intel/directions.yaml` | 可由项目资料支持的研究问题和阶段性判断。 |

例如 WAM 和 world-action-model 共用 `wam`。要追踪触觉，可以从旧资料里回查对应版本，给 Being-H0.8 补标，保留更早版本原有的标签。组合查询用 `/collections/?view=all&tag=wam&tag=tactile`。同一条资料要同时符合这两个标签才会出现。

「方向观察」只列方向名，点击可浏览对应资料。点资料里的项目名可按项目查看不同版本。「进展时间线」需要先选方向，也可以用 `/collections/?view=timeline&tag=jepa` 直接进入指定方向。搜索、项目和普通标签可进一步缩小范围。

三维关系图由资料归属自动生成。图中默认只标注方向名，普通标签只用于筛选。悬停或用 Tab 聚焦方向会展开相连的项目和资料名称，点按可固定选择并查看详情。每个项目只出现一次，未归入项目的综述和报告各自保留一个节点。连线表示存在匹配标签的资料，无法据此判断技术继承或能力已经得到验证。空间远近只用于排布，不代表时间或重要性。

拖动图面或按方向键旋转，用滚轮、双指或加减键缩放。点「自动旋转」可连续浏览，再点暂停。名称挤在一起时，图中会优先显示选中节点的名称。点连线或在详情区选择关联项可以查到原文。按 Home 或点「复位」恢复视角，按 Esc 或点空白处取消选择。

论文、速读、资源、综述和随笔由 Hugo 自动汇入。已有综述的时间线按链接与文章合并，独立文章可在元数据中填 `projects: [项目标识]`、`published_date` 和 `tags`。只有年份或站内收录日的资料可以通过项目、搜索和标签查找，精确时间线只显示有明确事件日期的记录。

情报库内容面向公开访问。优先链接原始来源，本站的图文和小图沿用已有资源包。原始论文 PDF 继续走独立归档流程，收录无需下载大文件。

### 独立的非论文资料文章

使用 `resource-intake-triage`。

适用内容:

- 公司产品发布
- 开源项目
- 在线网站工具
- 技术文章
- Demo、视频、Playground
- 感觉以后会有用但现在没时间细看的资料

输出位置:

```text
content/resources/<slug>/index.md
```

核心字段:

```yaml
resource_type: "web-tool"
status: "triaged"
source_url: ""
source_name: ""
cover: ""
cover_caption: ""
cover_source: ""
cover_credit: ""
use_case: ""
why_save: ""
topics: []
tags: []
```

优先使用官方项目页、产品页、论文项目页或仓库提供的相关图片作为封面；必须保留 `cover_source` 和 `cover_credit`，避免使用泛化装饰图。

### 论文速读

使用 `paper-brief-publishing`，并优先调用已安装的外部 `paper-search` skill/CLI。

适用内容:

- arXiv 链接
- 论文标题
- 项目主页
- DOI、Semantic Scholar、OpenReview 等论文入口

输出位置:

```text
content/paper-briefs/<slug>/index.md
```

常用命令:

```bash
paper-search search "<query>" -n 3 -s arxiv,semantic,crossref,openalex
paper-search sources
```

论文速读不保存 PDF。需要精读时，再用 `paper-note-publishing` 整理到 `content/papers/`。

### 主题综述

使用 `topic-survey`。

适用内容:

- 某个研究方向最近有什么进展
- 某类工具生态有哪些代表项目
- 多家公司/多个项目之间的横向比较

输出位置:

```text
content/surveys/<topic-slug>/index.md
```

正式系统综述才使用外部 `literature-review` skill；日常整理默认不走重型综述流程。

## 已安装的外部 Skills

- `paper-search`: 学术论文多源检索，配套 CLI `paper-search`。
- `pdf`: 精读阶段需要检查 PDF 布局、抽取全文或看图时使用。
- `playwright`: 改站点页面或导航后，用真实浏览器检查页面。
- `literature-review`: 正式系统综述时使用，日常不用默认触发。

## 状态约定

- `inbox`: 只保存，尚未整理。
- `triaged`: 已看过来源，写过摘要和标签。
- `useful`: 已确认经常有用或值得重点保留。
- `archived`: 过时、重复、失效或暂时不再有价值。
- `draft`: 主题综述或笔记初稿。
- `maintained`: 已复查并可作为稳定入口的主题综述。

## 定期整理

使用 `repo-curation-maintenance`。

推荐每积累一批资料后做一次:

1. 找出 `status: inbox` 的条目。
2. 检查重复链接。
3. 统一 `topics` 和 `tags`。
4. 标记失效或过时资料为 `archived`。
5. 把值得深读的论文从 `paper-briefs` 提升到 `papers`。
