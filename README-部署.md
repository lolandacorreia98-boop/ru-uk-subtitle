# 俄乌字幕站 · GitHub 版（已备好，等账号）

不用绑卡。结构：网站+海报+字体（约194MB）放 GitHub Pages，
1,407 个透明动画 WebM（1.8GB）放 GitHub Releases。
注意两个真实上限（已核对 GitHub 官方文档）：
- Pages 发布站最大 1GB、每月带宽软上限 100GB——咱们 194MB 没问题；
- 单个 Release 最多 1,000 个附件，所以 WebM 已拆成 media-webm-1（700个）
  和 media-webm-2（707个）两个 Release，前端按 webm-map.js 自动找对直链。
  Release 总大小和下载带宽官方不设限。

## 你要做的（只剩注册+连接）
1. 打开 github.com 注册免费账号（邮箱+密码，不绑卡），邮箱点验证链接。
2. 回来告诉我账号名，并连接 GitHub 授权。
3. 我跑 deploy.sh：建公开仓库、推站、开 Pages、传两个 Release 的 WebM，
   最后给你 https://<账号>.github.io/ru-uk-subtitle-site/ 公开网址。

## 内容
- index.html + assets/：前端（5,252 条，俄乌预览/搜索/组合单导出）
- data/index.json + data/details/*.json：静态接口（全量索引+参数分片）
- media/posters（1,475）+ media/fonts（99）
- llms.txt：给 Muse/AI 的调用规范；webm-manifest.json：WebM 分包对照
