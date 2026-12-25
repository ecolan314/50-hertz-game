// 50 ГЕРЦ: Економіка дефіциту (v2.6.0) — Central Balance & Game Config
'use strict';

const BALANCE = {
  aesBuildCost: 4500000,
  aesReadyCost: 6800000,
  aesReadyAgeDays: 5.0,
  tesBuildCost: 2200000,
  tesReadyCost: 3200000,
  tesReadyAgeDays: 4.5,
  aesBaseMaintPerH: 40000,
  tesBaseMaintPerH: 12000,
  ageStepLow: 0.12,   // +12%/day up to 5 days
  ageStepHigh: 0.25,  // +25%/day after 5 days
  ageThresholdDays: 5.0
};

// =========================================================================
    // 2. CONSTANTS, SEASONS & CONSUMER TEMPLATES
    // =========================================================================
    const GAME_SEC_PER_HOUR = 15.0;
    const ACHR1_LIMIT_SEC = 5.0;
    const ACHR_LIMIT_SEC = 10.0;
    const BLACKOUT_REAL_SEC = 5.0;
    const MAX_FEEDERS = 14;

    const DIFF_PRESETS = {
      standard: { name: 'Стандарт', hubLimit: 75, opexMult: 1.0, freezeLimitH: 6.0, stackDay: 22, emgIntervalH: 95 },
      hardcore: { name: 'Хардкор',  hubLimit: 65, opexMult: 1.35, freezeLimitH: 4.5, stackDay: 14, emgIntervalH: 68 }
    };

    const SEASONS = [
      { name: 'Весна',  sunrise: 6.5, sunset: 19.5, kSolar: 0.72, hydroMod: 1.20, baseTemp: 11, tempSwing: 5 },
      { name: 'Літо',   sunrise: 5.5, sunset: 21.0, kSolar: 1.00, hydroMod: 0.85, baseTemp: 28, tempSwing: 6 },
      { name: 'Осінь',  sunrise: 7.0, sunset: 18.0, kSolar: 0.52, hydroMod: 1.00, baseTemp: 7,  tempSwing: 5 },
      { name: 'Зима',   sunrise: 8.5, sunset: 16.0, kSolar: 0.22, hydroMod: 0.75, baseTemp: -9, tempSwing: 6 }
    ];

    const WEATHERS = [
      { name: 'Ясно',   kWeather: 1.00, tempMod: 2 },
      { name: 'Хмарно', kWeather: 0.45, tempMod: 0 },
      { name: 'Негода', kWeather: 0.15, tempMod: -4 }
    ];

    // 6 starting consumers: 3 critical infrastructure + 2 residential + 1 factory
    const INITIAL_FEEDER_TPLS = [
      { id: 'hosp',  name: 'Лікарня №4',       type: 'crit',      hub: 'N', baseMW: 3.0,  tariff: 4320,  queue: 0, baseCrit: true,  contract: false, x: 0.20, y: 0.25 },
      { id: 'water', name: 'Водоканал',        type: 'crit',      hub: 'N', baseMW: 4.2,  tariff: 4320,  queue: 0, baseCrit: true,  contract: false, x: 0.40, y: 0.20 },
      { id: 'heat',  name: 'Тепломережа',      type: 'crit',      hub: 'S', baseMW: 4.5,  tariff: 4320,  queue: 0, baseCrit: true,  contract: false, x: 0.62, y: 0.78 },
      { id: 'titan', name: 'Завод Титан',      type: 'contract',  hub: 'S', baseMW: 10.5, tariff: 21250, queue: 2, baseCrit: false, contract: true,  x: 0.80, y: 0.74 },
      { id: 'res1',  name: 'ЖК Зарічний',      type: 'res',       hub: 'N', baseMW: 11.5, tariff: 4320,  queue: 1, baseCrit: false, contract: false, x: 0.14, y: 0.45 },
      { id: 'res2',  name: 'ЖК Парковий',      type: 'res',       hub: 'S', baseMW: 10.5, tariff: 4320,  queue: 3, baseCrit: false, contract: false, x: 0.18, y: 0.74 }
    ];

    const GROWTH_RES_TPLS = [
      { id: 'trans', name: 'Електротранспорт', type: 'transport', hub: 'S', baseMW: 7.5,  tariff: 6200,  queue: 0, baseCrit: true,  contract: false, x: 0.34, y: 0.78 },
      { id: 'res3',  name: 'Масив Оболонь',    type: 'res',       hub: 'N', baseMW: 12.0, tariff: 4320,  queue: 3, baseCrit: false, contract: false, x: 0.80, y: 0.24 },
      { id: 'res4',  name: 'ЖК Сонячний',      type: 'res',       hub: 'S', baseMW: 11.5, tariff: 4320,  queue: 1, baseCrit: false, contract: false, x: 0.48, y: 0.84 },
      { id: 'res5',  name: 'Квартал Лісовий',  type: 'res',       hub: 'N', baseMW: 12.5, tariff: 4320,  queue: 2, baseCrit: false, contract: false, x: 0.54, y: 0.18 }
    ];

    const GROWTH_BIZ_TPLS = [
      { id: 'mall',   name: 'ТРЦ Галактика',    type: 'biz',      profile: 'standard', hub: 'N', baseMW: 4.2,  tariff: 8500,  queue: 3, baseCrit: false, contract: false, fee: 450000,  x: 0.68, y: 0.24 },
      { id: 'dc',     name: 'Дата-Центр Cloud', type: 'contract', profile: 'flat',     hub: 'N', baseMW: 9.5,  tariff: 21250, queue: 0, baseCrit: false, contract: true,  fee: 950000,  x: 0.76, y: 0.42 },
      { id: 'evhub',  name: 'Зарядний Хаб EV',  type: 'biz',      profile: 'ev',       hub: 'N', baseMW: 8.5,  tariff: 9400,  queue: 3, baseCrit: false, contract: false, fee: 680000,  x: 0.62, y: 0.40 },
      { id: 'hub',    name: 'Логістичний Хаб',  type: 'biz',      profile: 'standard', hub: 'S', baseMW: 8.5,  tariff: 9200,  queue: 3, baseCrit: false, contract: false, fee: 650000,  x: 0.74, y: 0.84 },
      { id: 'cold',   name: 'Холодокомбінат',   type: 'biz',      profile: 'cold',     hub: 'S', baseMW: 9.0,  tariff: 9800,  queue: 2, baseCrit: false, contract: false, fee: 740000,  x: 0.30, y: 0.56 },
      { id: 'ev',     name: 'Промзона Південь', type: 'biz',      profile: 'standard', hub: 'S', baseMW: 11.0, tariff: 8900,  queue: 1, baseCrit: false, contract: false, fee: 780000,  x: 0.84, y: 0.54 },
      { id: 'greenh', name: 'Агрокомплекс Тепл', type: 'biz',     profile: 'greenh',   hub: 'N', baseMW: 9.5,  tariff: 9100,  queue: 2, baseCrit: false, contract: false, fee: 720000,  x: 0.32, y: 0.42 }
    ];
