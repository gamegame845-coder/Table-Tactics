# Table Tactics · 온라인 보드게임

오목, 바둑, 체스를 한곳에서 할 수 있는 웹 서비스입니다. 일반 대전과 랭크 대전, 관전, 경기 중 재접속을 지원합니다.

## 서버에서 하는 일

- 플레이어가 둔 수가 게임 규칙에 맞는지 확인하고 경기 상태를 WebSocket으로 양쪽에 전달합니다.
- 진행 중인 경기와 매칭 대기열은 서버 메모리에서 관리합니다. 경기 결과와 랭크 기록은 PostgreSQL에 저장합니다.
- 개발 환경에서는 PostgreSQL 없이 JSON 저장 방식으로도 실행할 수 있습니다.

화면은 React와 TypeScript, 서버는 Node.js로 작성했습니다. 경기 규칙은 [server/game-rules.js](server/game-rules.js), 저장 방식은 [server/store.js](server/store.js)에서 볼 수 있습니다.

## 로컬 실행

```bash
npm ci
npm run online
```

서버의 기본 포트는 `8787`입니다. 데이터베이스나 로그인 연동이 필요하면 [.env.example](.env.example)과 [운영 문서](docs/operations.md)를 참고하세요. 규칙과 서버 동작은 `npm test`로 확인할 수 있습니다.

[서비스 열기](https://tabletactics.kr/)
