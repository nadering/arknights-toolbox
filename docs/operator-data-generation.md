# 오퍼레이터 데이터 생성

## 용어

`release event`는 오퍼레이터가 추가된 이벤트 하나를 의미합니다.

```txt
예: 사세행 이벤트에 어떤 오퍼레이터들이 같이 출시됐는지 묶은 데이터
```

`releaseInfo`는 오퍼레이터마다 붙는 출시 정보입니다.

```txt
예: 이 오퍼레이터는 어떤 이벤트에서 나왔고, 출시 순서는 몇 번째인지
```

`release event draft`는 `operatorReleaseEventList`에 넣기 위한 초안입니다. 그대로 쓰는 파일이 아니라, 보고 필요한 부분만 수동 파일에 옮기면 됩니다.

---

## 실행 순서

`.env.local`의 `ARKNIGHTS_GAMEDATA_PATH`는 KR 게임 데이터 저장소, `ARKNIGHTS_CN_GAMEDATA_PATH`는 CN 게임 데이터 저장소의 루트를 가리킵니다. 경로가 맞는지 `npm run check:gamedata`와 `npm run check:cn-gamedata`로 확인할 수 있습니다. 게임 데이터 저장소를 먼저 최신화합니다.

```bash
git -C <ARKNIGHTS_GAMEDATA_PATH> pull
git -C <ARKNIGHTS_CN_GAMEDATA_PATH> pull
```

### 중국 서버 미래시 업데이트

`npm run prepare:cn-update`를 실행하면 [operator-cn-update-report.md](../src/data/operator/generated/operator-cn-update-report.md)가 생깁니다. 직전에 생성된 앱 데이터와 현재 게임 데이터를 비교하므로 `generate:operators`보다 먼저 실행합니다.

- `operator-override.ts`에 추가하거나 갱신할 항목을 중국어 원문과 함께 보여줍니다. `preferSkillIndexes`에는 1·2·3스킬을 각각 `0`·`1`·`2`로 적습니다. `preferModules`에는 모듈 타입과 목표 레벨을 적습니다. 기존 override의 번역, 별명, 추천값은 초안에 포함됩니다.
- 신규 오퍼레이터가 처음부터 가진 모듈과 기존 오퍼레이터에 추가된 CN 모듈을 모두 보여줍니다. 이미 생성 데이터에 있는 CN 전용 모듈도 번역이 비어 있으면 검토 목록에 나옵니다.
- 최근 반영된 CN 이벤트의 시작일을 기준으로 미등록 이벤트를 보여줍니다. 그보다 앞선 이벤트는 아직 출시 이벤트가 지정되지 않은 오퍼레이터 후보가 연결된 경우 표시합니다. 같은 커밋이나 모집 배너에서 찾은 후보는 최종 등록 전에 확인합니다.
- 새 이벤트나 오퍼레이터가 저장된 CN 스캔 결과에 없으면 Git 이력을 추가로 확인합니다. Git 이력을 생략하려면 `npm run prepare:cn-update -- --cached-history`를 실행합니다. 이 경우 이벤트와 모듈 목록은 최신 테이블에서 읽고, 이벤트 매핑에는 저장된 출시 후보를 사용합니다.

보고서의 초안을 검토해 `manual/operator-override.ts`와 `manual/operator-release-events.ts`에 반영한 뒤 실행합니다.

`prepare:cn-update`는 기존 생성 데이터를 기준으로 신규 항목을 찾으니 `generate:operators`보다 먼저 실행하세요.
생성된 operator-cn-update-report.md를 보고 수동 입력을 반영한 뒤, `generate:operator-release-info` → `generate:operators` 순서로 실행하면 됩니다.

```bash
npm run generate:operator-release-info
npm run generate:operators
```

### 출시 후보 및 이벤트 초안 개별 생성

글로벌·CN 출시 후보 파일과 이벤트 초안을 갱신할 때는 아래 명령을 사용합니다.

```bash
npm run scan:operator-release
npm run scan:cn-operator-release
npm run create:operator-release-event-draft

# 여기서 manual 파일을 직접 수정합니다.

npm run generate:operator-release-info
npm run generate:operators
```

---

## 1. `scan:operator-release`

사용 파일:

```txt
global game data
```

동작:

```txt
글로벌 서버 기준으로 출시 이벤트 / 오퍼레이터 후보를 찾습니다.
```

결과물:

```txt
src/data/operator/generated/operator-release-candidates.generated.ts
src/data/operator/generated/operator-release-candidate-report.md
```

---

## 2. `scan:cn-operator-release`

사용 파일:

```txt
CN game data
```

동작:

```txt
중국 서버 기준으로 미래시 출시 이벤트 / 오퍼레이터 후보를 찾습니다.
```

결과물:

```txt
src/data/operator/generated/operator-cn-release-candidates.generated.ts
src/data/operator/generated/operator-cn-release-candidate-report.md
```

---

## 3. `create:operator-release-event-draft`

사용 파일:

```txt
operator-cn-release-candidates.generated.ts
```

동작:

```txt
CN scan 결과로 operatorReleaseEventList에 넣을 이벤트 초안을 만듭니다.
이벤트 후보와 함께 출시된 오퍼레이터 ID를 추정합니다.
```

결과물:

```txt
src/data/operator/generated/operator-release-events.draft.generated.ts
```

---

## 4. draft 확인 후 직접 수정

수정 파일:

```txt
src/data/operator/manual/operator-release-events.ts
src/data/operator/manual/operator-override.ts
```

하는 일:

```txt
CN 업데이트 검토 보고서 또는 이벤트 초안을 보고 operatorReleaseEventList를 직접 수정합니다.
신규 오퍼레이터의 번역명, 별명, 추천 스킬, 추천 모듈, growthType이 필요하면 operatorOverrideList도 직접 수정합니다.
```

주의할 점:

```txt
operator-release-events.draft.generated.ts는 참고용입니다.
최종 기준은 operatorReleaseEventList입니다.
```

---

## 5. `generate:operator-release-info`

사용 파일:

```txt
global & CN character_table.json
global & CN activity_table.json
src/data/operator/manual/operator-release-events.ts
src/data/operator/manual/operator-exclusions.ts
```

동작:

```txt
operatorReleaseEventList를 기준으로 오퍼레이터별 releaseInfo를 만듭니다.
activity_table.json의 startTime을 보고 이벤트 시작 날짜도 같이 만듭니다.
```

결과물:

```txt
src/data/operator/generated/operator-release-info-map.generated.ts
src/data/operator/generated/operator-release-events.generated.ts
src/data/operator/generated/operator-release-info-report.md
```

---

## 6. `generate:operators`

사용 파일:

```txt
global & CN character_table.json
global & CN skill_table.json
global & CN uniequip_table.json
src/data/operator/manual/operator-override.ts
src/data/operator/manual/custom-operators.ts
src/data/operator/generated/operator-release-info-map.generated.ts
```

동작:

```txt
실제로 앱에서 사용하는 최종 오퍼레이터 데이터를 생성합니다.
```

결과물:

```txt
src/data/operator/generated/operators.draft.generated.ts
src/data/operator/generated/operators.generated.ts
src/data/operator/generated/operator-by-id.generated.ts
src/data/operator/generated/operator-id-migration-map.generated.ts
src/data/operator/generated/operator-generation-report.md
```

---

## 보고서에서 가볍게 볼 것

```txt
operator-release-info-report.md
- Unknown Manual Operator Mappings
- Duplicate Operator Mappings
- Missing Release Event Start Times
- Unmapped Future Operators

operator-generation-report.md
- Missing Materials
- Duplicate Operator Overrides
- Missing Release Info
- Added Future Modules
```

`extract:operator-overrides`는 기존 레거시 오퍼레이터 데이터의 번역과 추천 설정을 옮길 때 사용하는 추출 명령입니다. CN 업데이트 검토에는 `prepare:cn-update`를 사용합니다.
