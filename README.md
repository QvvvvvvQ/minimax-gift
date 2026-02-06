# MiniMax 登录送 7 天 Key

活动网站：用户通过 MiniMax OAuth 登录后，即刻领取 7 天有效的 API Access Token。

**线上地址**: https://minimax-gift-production.up.railway.app/

## 使用流程

1. 访问网站，选择区域（CN / Global）
2. 点击「领取 7 天 Key」
3. 在弹出的 MiniMax 页面完成登录授权
4. 授权成功后，页面展示 Access Token（可一键复制）

## 技术实现

- **后端**: Node.js + Express，处理 OAuth Device Code 流程（含 PKCE）
- **前端**: 原生 HTML/CSS/JS，轮询授权状态
- **部署**: Railway

### API

| 接口 | 说明 |
|------|------|
| `POST /api/auth/start` | 发起授权，返回 userCode 和验证链接 |
| `GET /api/auth/poll/:sessionId` | 轮询授权状态，成功后返回 token |

## 本地开发

```bash
npm install
node server.js
# 访问 http://localhost:3000
```

## 项目结构

```
├── server.js          # Express 后端
├── public/
│   ├── index.html     # 活动页面
│   ├── style.css      # 样式
│   └── app.js         # 前端逻辑
└── package.json
```
