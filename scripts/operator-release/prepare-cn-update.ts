import fs from "node:fs";
import path from "node:path";
import { cnOperatorReleaseCandidateList } from "@/data/operator/generated/operator-cn-release-candidates.generated";
import { latestOperatorReleaseEventByServer } from "@/data/operator/generated/operator-release-events.generated";
import { generatedOperatorList } from "@/data/operator/generated/operators.generated";
import {
  operatorOverrideList,
  type OperatorOverride,
} from "@/data/operator/manual/operator-override";
import { operatorReleaseEventList } from "@/data/operator/manual/operator-release-events";
import type { OperatorReleaseEvent } from "@/data/operator/manual/operator-release-types";
import {
  loadCnGamedataPath,
  loadGamedataPath,
} from "../operator-generator/loaders/load-gamedata-path";
import { createFilteredOperatorRecord } from "../operator-generator/parsers/filter-normal-operators";
import type { CharacterTableForParser } from "../operator-generator/parsers/parse-character-table";
import {
  parseCharacterSkillInfo,
  parseSkillTable,
  type SkillTableForParser,
} from "../operator-generator/parsers/parse-skill-table";
import {
  parseUniequipTable,
  type UniequipTableForParser,
} from "../operator-generator/parsers/parse-uniequip-table";
import {
  CN_ACTIVITY_TABLE_PATH,
  CN_CHARACTER_TABLE_PATH,
  CN_SKILL_TABLE_PATH,
  CN_UNIEQUIP_TABLE_PATH,
  GLOBAL_ACTIVITY_TABLE_PATH,
  GLOBAL_CHARACTER_TABLE_PATH,
  GLOBAL_UNIEQUIP_TABLE_PATH,
} from "../table-path";
import type { ActivityTable } from "./activity-types";
import { classifyActivity } from "./classify-activity";
import type { CnReleaseCandidate } from "./cn-release-candidate-types";
import { isGitAncestor } from "./git-utils";
import { scanCnReleaseCandidates } from "./scan-cn-release-candidates";

const REPORT_PATH =
  "src/data/operator/generated/operator-cn-update-report.md";

const readLatestJsonFile = <TValue>(repositoryPath: string, filePath: string) => {
  const rawJson = fs.readFileSync(path.join(repositoryPath, filePath), "utf-8");
  return JSON.parse(rawJson) as TValue;
};

const createDraftLines = (entry: OperatorOverride | OperatorReleaseEvent) => {
  return ["```ts", `${JSON.stringify(entry, null, 2)},`, "```"];
};

const getActivityCandidateOperators = (
  activityId: string,
  candidates: CnReleaseCandidate[],
  unmappedOperatorIds: Set<string>,
) => {
  const eventBatches = candidates.filter((batch) =>
    batch.addedActivityList.some((activity) => activity.id === activityId),
  );
  const gachaIds = new Set(
    eventBatches.flatMap((batch) => batch.addedGachaList.map(({ id }) => id)),
  );
  const candidateIds = new Set<string>();

  for (const batch of candidates) {
    if (batch.kind !== "cn_release_candidate") {
      continue;
    }
    const sameCommit = eventBatches.some(
      (eventBatch) => eventBatch.commitHash === batch.commitHash,
    );
    const sharedGacha = batch.addedGachaList.some(({ id }) => gachaIds.has(id));
    if (!sameCommit && !sharedGacha) {
      continue;
    }

    for (const { charId } of batch.addedOperatorList) {
      if (unmappedOperatorIds.has(charId)) {
        candidateIds.add(charId);
      }
    }
  }

  return [...candidateIds];
};

const dateInCn = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const main = () => {
  const cnGamedataPath = loadCnGamedataPath();
  const globalGamedataPath = loadGamedataPath();
  const { operatorRecord: cnOperators } = createFilteredOperatorRecord(
    readLatestJsonFile<CharacterTableForParser>(cnGamedataPath, CN_CHARACTER_TABLE_PATH),
  );
  const { operatorRecord: globalOperators } = createFilteredOperatorRecord(
    readLatestJsonFile<CharacterTableForParser>(globalGamedataPath, GLOBAL_CHARACTER_TABLE_PATH),
  );
  const cnSkills = parseSkillTable(
    readLatestJsonFile<SkillTableForParser>(cnGamedataPath, CN_SKILL_TABLE_PATH),
  );
  const cnModules = parseUniequipTable(
    readLatestJsonFile<UniequipTableForParser>(cnGamedataPath, CN_UNIEQUIP_TABLE_PATH),
  );
  const globalModules = parseUniequipTable(
    readLatestJsonFile<UniequipTableForParser>(globalGamedataPath, GLOBAL_UNIEQUIP_TABLE_PATH),
  );
  const cnActivities = readLatestJsonFile<ActivityTable>(
    cnGamedataPath,
    CN_ACTIVITY_TABLE_PATH,
  );
  const globalActivities = readLatestJsonFile<ActivityTable>(
    globalGamedataPath,
    GLOBAL_ACTIVITY_TABLE_PATH,
  );

  const previousById = new Map(
    generatedOperatorList.map((operator) => [operator.id, operator]),
  );
  const overrideById = new Map<string, OperatorOverride>();
  for (const override of operatorOverrideList) {
    if (!overrideById.has(override.charId)) {
      overrideById.set(override.charId, override);
    }
  }
  const registeredEvents = new Set(
    operatorReleaseEventList.map((event) => event.id),
  );
  const mappedOperators = new Set(
    operatorReleaseEventList.flatMap((event) => event.operatorIds),
  );
  const unmappedOperatorIds = new Set(
    Object.keys(cnOperators).filter(
      (id) => !globalOperators[id] && !mappedOperators.has(id),
    ),
  );

  const operatorSections: string[] = [];
  let newOperatorCount = 0;
  let newModuleCount = 0;
  let overrideCount = 0;

  for (const charId of new Set([...Object.keys(cnOperators), ...previousById.keys()])) {
    const character = cnOperators[charId];
    const previous = previousById.get(charId);
    const existing = overrideById.get(charId);
    const isCnOnly = character !== undefined && !globalOperators[charId];
    const isNewOperator = isCnOnly && previous === undefined;
    const skillList = character
      ? parseCharacterSkillInfo(character, cnSkills).skillList
      : [];
    const globalTypes = new Set(
      globalModules[charId]?.moduleList.map(({ type }) => type),
    );
    const previousTypes = new Set(previous?.moduleList.map(({ type }) => type));
    const moduleList = (cnModules[charId]?.moduleList ?? []).filter(({ type }) => {
      return (
        !globalTypes.has(type) &&
        (!previousTypes.has(type) || !existing?.translatedModuleNames?.[type])
      );
    });
    const missingName = isCnOnly && !existing?.translatedName;
    const missingSkills = isCnOnly
      ? skillList.filter(({ skillId }) => !existing?.translatedSkillNames?.[skillId])
      : [];
    if (
      !isNewOperator &&
      !missingName &&
      missingSkills.length === 0 &&
      moduleList.length === 0
    ) {
      continue;
    }

    const cnName = character?.name ?? character?.appellation;
    const name = existing?.translatedName ?? previous?.name ?? cnName ?? charId;
    const draft: OperatorOverride = { ...(existing ?? { charId, nicknameList: [] }) };
    if (missingName) {
      draft.translatedName = cnName ?? charId;
    }
    if (skillList.length > 0) {
      draft.preferSkillIndexes ??= [];
    }
    if (moduleList.length > 0) {
      draft.preferModules ??= [];
    }
    if (missingSkills.length > 0) {
      draft.translatedSkillNames = {
        ...existing?.translatedSkillNames,
        ...Object.fromEntries(
          missingSkills.map(({ skillId, name }) => [skillId, name]),
        ),
      };
    }
    const untranslatedModules = moduleList.filter(
      ({ type }) => !existing?.translatedModuleNames?.[type],
    );
    if (untranslatedModules.length > 0) {
      draft.translatedModuleNames = {
        ...existing?.translatedModuleNames,
        ...Object.fromEntries(
          untranslatedModules.map(({ type, name }) => [type, name]),
        ),
      };
    }

    if (isNewOperator) {
      newOperatorCount++;
    }
    newModuleCount += moduleList.filter(({ type }) => !previousTypes.has(type)).length;
    overrideCount++;
    operatorSections.push(
      `### ${name} · \`${charId}\``,
      "",
      `- ${isNewOperator ? "신규 오퍼레이터" : "기존 오퍼레이터"} / ${existing ? "기존 override 항목 갱신" : "override 항목 추가"}`,
    );
    if (cnName && cnName !== name) {
      operatorSections.push(`- 중국어 이름 ${cnName}`);
    }
    for (const [index, skill] of skillList.entries()) {
      operatorSections.push(
        `- ${index + 1}스킬 → 인덱스 \`${index}\` · \`${skill.skillId}\` · ${skill.name}`,
      );
    }
    for (const { moduleId, type, name } of moduleList) {
      const status = previousTypes.has(type) ? "번역 확인" : "신규 모듈";
      operatorSections.push(`- ${status} · \`${type}\` · ${name} (\`${moduleId}\`)`);
    }
    operatorSections.push("", ...createDraftLines(draft), "");
  }

  const baselineStart = latestOperatorReleaseEventByServer.future.startTime ?? 0;
  const eventCandidates = Object.values(cnActivities.basicInfo)
    .filter(({ id }) => !registeredEvents.has(id) && !globalActivities.basicInfo[id])
    .map((activity) => ({ activity, ...classifyActivity(activity) }))
    .filter(({ category, isRerun }) => category !== "other" && !isRerun)
    .sort((a, b) => b.activity.startTime - a.activity.startTime);

  const cachedEventIds = new Set(
    cnOperatorReleaseCandidateList.flatMap(
      (batch) => batch.addedActivityList.map(({ id }) => id),
    ),
  );
  const cachedOperatorIds = new Set(
    cnOperatorReleaseCandidateList.flatMap(
      (batch) => batch.addedOperatorList.map(({ charId }) => charId),
    ),
  );
  const hasUnscannedEvent = eventCandidates.some(({ activity }) => {
    return activity.startTime >= baselineStart && !cachedEventIds.has(activity.id);
  });
  const hasUnscannedOperator = [...unmappedOperatorIds].some((id) => {
    return !cachedOperatorIds.has(id);
  });
  let candidates = cnOperatorReleaseCandidateList;
  let historySource = "저장된 CN 출시 후보";
  if (
    !process.argv.includes("--cached-history") &&
    (hasUnscannedEvent || hasUnscannedOperator)
  ) {
    console.log("신규 출시 후보를 찾기 위해 CN 출시 이력을 스캔합니다.");
    const cachedHead = cnOperatorReleaseCandidateList[0]?.commitHash;
    const afterCommit =
      cachedHead && isGitAncestor(cnGamedataPath, cachedHead) ? cachedHead : undefined;
    try {
      const scanned = scanCnReleaseCandidates(cnGamedataPath, globalGamedataPath, afterCommit);
      candidates = afterCommit ? [...cnOperatorReleaseCandidateList, ...scanned] : scanned;
      historySource = "최신 CN Git 이력";
    } catch (error) {
      historySource = "저장된 CN 출시 후보 (Git 이력 조회 실패)";
      const message = error instanceof Error ? error.message : String(error);
      console.warn(`CN Git 이력 조회 실패. 저장된 출시 후보로 검토를 계속합니다.\n${message}`);
    }
  }

  const eventSections: string[] = [];
  let eventCount = 0;
  for (const { activity, category } of eventCandidates) {
    const operatorIds = getActivityCandidateOperators(
      activity.id,
      candidates,
      unmappedOperatorIds,
    );
    if (activity.startTime < baselineStart && operatorIds.length === 0) {
      continue;
    }

    eventCount++;
    const draft: OperatorReleaseEvent = {
      id: activity.id,
      name: activity.name,
      category,
      server: "future",
      source: "cn_git_history",
      operatorIds,
    };
    eventSections.push(
      `### ${activity.name} · \`${activity.id}\``,
      "",
      `- CN 시작일 ${activity.startTime > 0 ? dateInCn.format(activity.startTime * 1000) : "없음"} / 분류 \`${category}\``,
      `- 매핑 확인 필요 · ${operatorIds.length > 0 ? "같은 커밋 또는 모집 배너를 공유한 후보" : "연결된 오퍼레이터 후보 없음"}`,
      ...operatorIds.map((id) => `  - \`${id}\` · ${cnOperators[id].name ?? id}`),
      "",
      ...createDraftLines(draft),
      "",
    );
  }

  const lines = [
    "# 중국 서버 미래시 업데이트 검토",
    "",
    `신규 오퍼레이터 ${newOperatorCount}명 · 신규 모듈 ${newModuleCount}개 · override 검토 ${overrideCount}건 · 이벤트 검토 ${eventCount}건`,
    "",
    `이벤트 매핑 참고 자료 · ${historySource}`,
    "",
    "## operator-override.ts",
    "",
    "초안의 중국어 이름은 한국어로 바꿉니다. `preferSkillIndexes`는 0부터 시작합니다. 빈 추천 배열에는 사용할 스킬과 모듈을 직접 선택해 넣습니다.",
    "기존 override 갱신 건은 같은 `charId`의 항목 전체를 초안으로 교체할 수 있습니다.",
    "`preferModules`는 모듈 타입과 목표 레벨을 써서 지정합니다. 예를 들어 `[{ type: \"PRP-X\", level: 3 }]`입니다.",
    "",
    ...(operatorSections.length ? operatorSections : ["검토할 항목 없음", ""]),
    "## operator-release-events.ts",
    "",
    "이벤트 이름과 `operatorIds`를 확인한 뒤 초안을 반영합니다.",
    "",
    ...(eventSections.length ? eventSections : ["검토할 항목 없음", ""]),
    "## 이벤트에 아직 등록되지 않은 CN 오퍼레이터",
    "",
    ...[...unmappedOperatorIds].map((id) => `- \`${id}\` · ${cnOperators[id].name ?? id}`),
    ...(unmappedOperatorIds.size ? [] : ["미등록 오퍼레이터 없음"]),
    "",
  ];

  fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
  fs.writeFileSync(REPORT_PATH, lines.join("\n"), "utf-8");
  console.log(`신규 오퍼레이터 ${newOperatorCount}명, 신규 모듈 ${newModuleCount}개, 이벤트 검토 ${eventCount}건`);
  console.log(`생성 완료: ${REPORT_PATH}`);
};

main();
