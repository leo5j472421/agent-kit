# agent-kit

公司的 omp + Herdr 開發環境，分三層：

| 層 | 位置 | 內容 |
|---|---|---|
| omp 外掛 | `omp/team-kit`（marketplace `agent-kit`） | remotes-ai MCP；next-steps、usage-status、matt-flow、jev-skill-hint extensions |
| Herdr 外掛 | `herdr/k8s` | `leo.k8s`：在 overlay pane 開唯讀 k9s |
| 設定精靈 | `bootstrap.sh` + `kit.conf` | 外掛管不到的部分：工具、SSH 金鑰、devbox 連線、Herdr 遠端機器、金鑰保存 |

## 新同事安裝

需要 macOS、Homebrew、公司網路或 VPN，以及這個 repo 的讀取權限（請維護者把你加成 collaborator）。

```sh
brew install gh && gh auth login
gh repo clone leo5j472421/agent-kit ~/agent-kit
~/agent-kit/bootstrap.sh
```

精靈一步一步帶你做完以下 9 步；中途 Ctrl-C 可以隨時離開，重跑時會跳過已經完成的部分：

1. 用 Homebrew 安裝缺少的 git、gh、herdr、omp、k9s、gcloud
2. GitHub 登入，並設定 git 透過 gh 認證（omp 和 Herdr 用 git 下載這個私有 repo）
3. GitLab SSH 金鑰：沒有 `~/.ssh/id_ed25519` 就產生一把，寫入 `~/.ssh/config`，複製公鑰並打開 GitLab 設定頁
4. `gcloud auth login`
5. Devbox：用 `gcloud compute ssh --tunnel-through-iap` 產生並登記 OS Login 金鑰，寫入 `Host <devbox>`（IAP ProxyCommand），測試 `ssh <devbox>`
6. Herdr：`herdr integration install omp`、安裝 k9s 外掛、加入快捷鍵 `prefix+shift+k`
7. Herdr：`herdr machine add <devbox> --label devbox`
8. omp：加入 marketplace、安裝 `team-kit@agent-kit`，可選擇加開 matt-flow 和 jev-skill-hint
9. remotes-ai 金鑰存進 macOS Keychain（service `remotes-ai-api-key`）

精靈寫入 `~/.ssh/config` 的內容都包在 `# >>> agent-kit … >>>` 標記之間，重跑時整段替換。你自己寫的同名 `Host` 會保留不動。非機密的回答（devbox 名稱、email）存在 `~/.config/agent-kit/answers.env`。

## 外掛刻意不管的事

- **SSH 私鑰與 `~/.ssh/config`**：屬於 OpenSSH。Herdr 的機器設定只存 label、SSH target 和 session，認證交給 OpenSSH。
- **Herdr 遠端安裝**：`herdr machine add` 要在遠端安裝或替換 Herdr 時，會在終端機裡問你，精靈不會替你回答。
- **API key**：不放進 repo。remotes-ai 先讀環境變數 `REMOTES_AI_API_KEY`，沒有才讀 Keychain。

## omp 外掛功能

```sh
omp plugin features team-kit                      # 看目前啟用哪些
omp plugin features team-kit --enable matt-flow   # 第一次 --enable 會取代預設組合，記得把 next-steps、usage-status 也一併 enable
```

| feature | 預設 | 需求 |
|---|---|---|
| next-steps | 開 | — |
| usage-status | 開 | 讀 omp 未公開的內部 API；omp 改版拿掉時，這行就不顯示 |
| matt-flow | 關 | `mattpocock-skills@mattpocock` 外掛 |
| jev-skill-hint | 關 | TypeSafe key（`/login typesafe` 或 `TYPESAFE_API_KEY`） |

外掛的 MCP server 會加上命名空間，工具名稱是 `mcp__team_kit_remotes_ai_*`。如果你的 `~/.omp/agent/mcp.json` 也有 `remotes-ai`，兩份會同時載入，刪掉其中一份即可。

## 維護

- 公司設定（GitLab host、GCP 專案與區域、devbox 前綴、快捷鍵）放在 `kit.conf`。
- 外掛有新版本時：調高 `omp/team-kit/package.json` 的 `version` 再 push，大家執行 `omp plugin upgrade team-kit@agent-kit` 與 `herdr plugin update leo.k8s`。
- `herdr/k8s` 和 `omp/team-kit/extensions` 是從 `herdr-k8s`、`omp-extensions` 用 `git subtree` 匯入的，原本的 commit 歷史都還在。從舊 repo 同步：

  ```sh
  git subtree pull --prefix=herdr/k8s ~/Code/side/herdr-k8s main
  git subtree pull --prefix=omp/team-kit/extensions ~/code/side/omp-extensions main
  ```

- 本機開發：`omp plugin marketplace add ./`（本機路徑）、`herdr plugin link "$PWD/herdr/k8s"`。如果你的 `~/.omp/agent/config.yml` 的 `extensions:` 還指向 omp-extensions，改裝 team-kit 前先拿掉那一行，避免 extensions 被載入兩次。
