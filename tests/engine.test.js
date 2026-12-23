/* Node unit tests: node tests/engine.test.js */
'use strict';
const E = require('../assets/engine.js');
let pass = 0, fail = 0;
function eq(name, actual, expected) {
  const a = JSON.stringify(actual), b = JSON.stringify(expected);
  if (a === b) { pass++; console.log('ok -', name); }
  else { fail++; console.log('FAIL -', name, 'actual:', a, 'expected:', b); }
}
function throwsMsg(name, fn, msg) {
  try { fn(); fail++; console.log('FAIL -', name, 'did not throw'); }
  catch (e) {
    if (e.message === msg) { pass++; console.log('ok -', name); }
    else { fail++; console.log('FAIL -', name, 'threw:', e.message, 'expected:', msg); }
  }
}
const ev = (s, ans) => E.formatRational(E.evaluateExpression(s, ans));

// Exact arithmetic (competitor test inputs)
eq('0.1+0.2 = 0.3', ev('0.1+0.2'), '0.3');
const third = E.evaluateExpression('1/3');
eq('1÷3 display rounds to 12 places', E.formatRational(third), '0.333333333333');
eq('1÷3×3 via Ans = 1 exactly', ev('Ans*3', third), '1');
eq('(12+8)×5 = 100', ev('(12+8)*5'), '100');
eq('200+10% = 220', ev('200+10%'), '220');
eq('200−10% = 180', ev('200-10%'), '180');
eq('3000−20% = 2400', ev('3000-20%'), '2,400');
eq('100×15% = 15', ev('100*15%'), '15');
eq('50% = 0.5', ev('50%'), '0.5');
eq('precedence 5+2×3 = 11', ev('5+2*3'), '11');
eq('thousands separator', ev('1234567+1'), '1,234,568');
eq('negative result', ev('3-10'), '-7');
eq('big exact multiply', ev('99999999*99999999'), '9,999,999,800,000,001');
throwsMsg('5÷0 friendly error', () => E.evaluateExpression('5/0'), '0では割れません');
throwsMsg('bad expression error', () => E.evaluateExpression('2++'), '式を確認してください');
throwsMsg('unclosed paren error', () => E.evaluateExpression('(2+3'), 'かっこを確認してください');

// Tax keys + tax tool
eq('1980 税込10% = 2,178', E.formatRational(E.taxKey(E.ratFromString('1980'), 10, 'in')), '2,178');
eq('2178 税抜10% = 1,980', E.formatRational(E.taxKey(E.ratFromString('2178'), 10, 'out')), '1,980');
eq('calcTax in 1980/10%', E.calcTax(1980, 10, 'in', 'floor'), { base: 1980, tax: 198, total: 2178, ratePercent: 10 });
eq('calcTax out 2178/10%', E.calcTax(2178, 10, 'out', 'floor'), { base: 1980, tax: 198, total: 2178, ratePercent: 10 });
eq('calcTax 8% floor 1980', E.calcTax(1980, 8, 'in', 'floor').total, 2138);
eq('calcTax 8% round 1980', E.calcTax(1980, 8, 'in', 'round').total, 2138);
eq('calcTax 8% ceil 1980', E.calcTax(1980, 8, 'in', 'ceil').total, 2139);

// Percent / discount
eq('30 is 15% of 200', E.percentCalc('ratio', 30, 200).value, 15);
eq('200の10% = 20', E.percentCalc('of', 10, 200).value, 20);
eq('増減率 200→220 = 10%', E.percentCalc('change', 200, 220).value, 10);
throwsMsg('percent ratio ÷0', () => E.percentCalc('ratio', 1, 0), '0では割れません');
eq('3000円 20%オフ', E.discountCalc(3000, 20, 'percent'), { final: 2400, saved: 600, percent: 20 });
eq('3000円 2割引き', E.discountCalc(3000, 2, 'wari'), { final: 2400, saved: 600, percent: 20 });

// Age / days
eq('age 2000-02-29 @2026-12-23', E.ageCalc('2000-02-29', '2026-12-23'),
  { years: 26, months: 9, days: 22, daysLived: 9794, nextBirthday: '2027-03-01', daysToNextBirthday: 68 });
eq('age on birthday', E.ageCalc('2000-05-10', '2026-05-10').years, 26);
eq('days 2026-12-23→2027-01-01', E.daysCalc('2026-12-23', '2027-01-01'),
  { diff: 9, inclusive: 10, weeks: 1, restDays: 2, weekdaysExclWeekend: 8 });
eq('days reversed', E.daysCalc('2027-01-01', '2026-12-23').diff, -9);

// Scientific
eq('sin(30°) = 0.5', E.formatFloat(E.evaluateScientific('sin(30)', true)), '0.5');
eq('cos(60°) = 0.5', E.formatFloat(E.evaluateScientific('cos(60)', true)), '0.5');
eq('√9 = 3', E.formatFloat(E.evaluateScientific('sqrt(9)', true)), '3');
eq('log(1000) = 3', E.formatFloat(E.evaluateScientific('log(1000)', true)), '3');
eq('2^10 = 1024', E.formatFloat(E.evaluateScientific('2^10', true)), '1,024');
eq('5! = 120', E.formatFloat(E.evaluateScientific('5!', true)), '120');
eq('scientific 200+10% = 220', E.formatFloat(E.evaluateScientific('200+10%', true)), '220');
throwsMsg('scientific ÷0', () => E.evaluateScientific('5/0', true), '0では割れません');
throwsMsg('sqrt(-1) error', () => E.evaluateScientific('sqrt(-1)', true), 'この値は計算できません');

eq('implicit multiply 2(3+4) = 14', ev('2(3+4)'), '14');
eq('scientific 2π', E.formatFloat(E.evaluateScientific('2pi', true)), '6.28318530718');
// v2: fraction display
eq('fraction 1/3', E.fractionString(E.evaluateExpression('1/3')), '1/3');
eq('fraction 2/3 reduced', E.fractionString(E.evaluateExpression('4/6')), '2/3');
eq('fraction -2/3', E.fractionString(E.evaluateExpression('-2/3')), '-2/3');
eq('fraction 7/3 improper', E.fractionString(E.evaluateExpression('7/3')), '7/3');
eq('fraction null for 1/2 (terminating)', E.fractionString(E.evaluateExpression('1/2')), null);
eq('fraction null for integer', E.fractionString(E.evaluateExpression('6/3')), null);
eq('fraction null for 0.25', E.fractionString(E.evaluateExpression('0.25')), null);

// v2: paste normalization
eq('paste full-width １，９８０＋１０％', E.normalizePaste('１，９８０＋１０％'), { expr: '1980+10%', action: null });
eq('paste 200円+税', E.normalizePaste('200円+税'), { expr: '200', action: 'tax-in' });
eq('paste 2,178円 税抜', E.normalizePaste('2,178円 税抜'), { expr: '2178', action: 'tax-out' });
eq('paste full-width parens/ops', E.normalizePaste('（１２＋８）×５'), { expr: '(12+8)*5', action: null });
eq('paste trailing =', E.normalizePaste('200+10%='), { expr: '200+10%', action: null });
throwsMsg('paste rejects script', () => E.normalizePaste('alert(1)'), '貼り付けた内容を確認してください');
throwsMsg('paste rejects empty', () => E.normalizePaste('円'), '貼り付けた内容を確認してください');
eq('paste then evaluate = 2178', ev(E.normalizePaste('１，９８０＋１０％').expr), '2,178');

// v2: tax key rounding (exact)
const taxFmt = (v, rate, dir, mode) =>
  E.formatRational(E.taxKeyRounded(E.ratFromString(String(v)), rate, dir, mode));
eq('税込 1980 10% 切り捨て = 2178', taxFmt(1980, 10, 'in', 'floor'), '2,178');
eq('税込 105 10% 切り捨て = 115', taxFmt(105, 10, 'in', 'floor'), '115');
eq('税込 105 10% 四捨五入 = 116', taxFmt(105, 10, 'in', 'round'), '116');
eq('税込 101 10% 切り上げ = 112', taxFmt(101, 10, 'in', 'ceil'), '112');
eq('税抜 2178 10% 切り捨て = 1980', taxFmt(2178, 10, 'out', 'floor'), '1,980');
eq('税抜 1100 8% 四捨五入', taxFmt(1100, 8, 'out', 'round'), '1,019');

// v2: multi-item tax, mixed rates
eq('multi-item mixed 10%+8%', E.multiItemTax(
  [{ amount: 1000, rate: 10 }, { amount: 3000, rate: 10 }, { amount: 1000, rate: 8 }], 'floor'),
  { byRate: [
      { rate: 10, base: 4000, tax: 400, total: 4400 },
      { rate: 8, base: 1000, tax: 80, total: 1080 }],
    base: 5000, tax: 480, total: 5480 });
eq('multi-item rounding per rate group', E.multiItemTax(
  [{ amount: 105, rate: 10 }, { amount: 105, rate: 10 }], 'floor').total, 231);
throwsMsg('multi-item negative', () => E.multiItemTax([{ amount: -1, rate: 10 }], 'floor'),
  '金額と税率を確認してください');

// v2: reverse percent / percent change
eq('元の数 20%増えて120 → 100', E.percentCalc('original', 20, 120).value, 100);
eq('元の数 20%減って80 → 100', E.percentCalc('original', -20, 80).value, 100);
eq('増減率 100→80 = -20%', E.percentCalc('change', 100, 80).value, -20);
throwsMsg('元の数 -100%', () => E.percentCalc('original', -100, 50), 'この増減率では計算できません');

// v2: history total
eq('history total', E.historyTotal(['1,980', '20', '0.5']), '2,000.5');
eq('history total empty', E.historyTotal([]), '0');
eq('history total skips junk', E.historyTotal(['100', 'abc']), '100');


// v5 fix pack: tan domain, discount validation, reversed days, exact factorial
throwsMsg('tan(90°) undefined', () => E.evaluateScientific('tan(90)', true), 'この値は計算できません');
throwsMsg('tan(270°) undefined', () => E.evaluateScientific('tan(270)', true), 'この値は計算できません');
throwsMsg('tan(-90°) undefined', () => E.evaluateScientific('tan(-90)', true), 'この値は計算できません');
throwsMsg('tan(pi/2) RAD undefined', () => E.evaluateScientific('tan(pi/2)', false), 'この値は計算できません');
eq('tan(45°) = 1', E.formatFloat(E.evaluateScientific('tan(45)', true)), '1');
eq('tan(89°) large but finite', E.evaluateScientific('tan(89)', true) > 57, true);
throwsMsg('discount 150%オフ rejected', () => E.discountCalc(1000, 150, 'percent'), '金額と割引率を確認してください');
throwsMsg('discount negative price rejected', () => E.discountCalc(-1000, 20, 'percent'), '金額と割引率を確認してください');
throwsMsg('discount 11割 rejected', () => E.discountCalc(1000, 11, 'wari'), '金額と割引率を確認してください');
eq('discount 100%オフ = 0円', E.discountCalc(1000, 100, 'percent').final, 0);
eq('days reversed consistent signs', E.daysCalc('2027-01-01', '2026-12-23'),
  { diff: -9, inclusive: -10, weeks: 1, restDays: 2, weekdaysExclWeekend: -8 });
eq('100! exact integer string',
  E.evaluateScientificDetailed('100!', true).exact.replace(/,/g, ''),
  '93326215443944152681699238856266700490715968264381621468592963895217599993229915608941463976156518286253697920827223758251185210916864000000000000000000000000');
eq('5! exact', E.evaluateScientificDetailed('5!', true).exact, '120');
eq('5!+1 not exact-labelled', E.evaluateScientificDetailed('5!+1', true).exact, null);

// v5: time
eq('time add 1:30+0:45', E.timeCalc([1, 30, 0], [0, 45, 0], 'add').text, '2時間15分');
eq('time sub 2:00-0:45', E.timeCalc([2, 0, 0], [0, 45, 0], 'sub').text, '1時間15分');
eq('time sub negative', E.timeCalc([0, 30, 0], [1, 0, 0], 'sub').text, '−0時間30分');
eq('time convert 1.5h', E.timeConvert(1.5, 'h'), { hours: 1.5, minutes: 90, seconds: 5400, text: '1時間30分' });
eq('time convert 90m', E.timeConvert(90, 'm').hours, 1.5);
eq('work 9-18 break60', E.workTimeCalc('09:00', '18:00', 60).text, '8時間0分');
eq('work overnight 22-6 break60', E.workTimeCalc('22:00', '06:00', 60),
  { workMinutes: 420, text: '7時間0分', decimalHours: 7, nextDay: true });
throwsMsg('work break too long', () => E.workTimeCalc('09:00', '10:00', 120), '休憩時間が長すぎます');
throwsMsg('time negative rejected', () => E.timeCalc([-1, 0, 0], [0, 0, 0], 'add'), '時間を入力してください');

// v5: gasoline
eq('gasoline 100km 15km/L 170円', Math.round(E.gasolineCalc(100, 15, 170).cost), 1133);
eq('gasoline liters', E.formatFloat(E.gasolineCalc(150, 15, 170).liters), '10');
eq('fuel efficiency 450km/30L', E.fuelEfficiencyCalc(450, 30).kmPerLiter, 15);
throwsMsg('gasoline zero efficiency', () => E.gasolineCalc(100, 0, 170), '距離・燃費・価格を確認してください');
throwsMsg('efficiency zero liters', () => E.fuelEfficiencyCalc(100, 0), '距離と給油量を確認してください');

// v5: hourly
eq('hourly 1100 x 5.5h', E.hourlyCalc(1100, 5, 30).pay, 6050);
eq('hourly reverse 50000/1100', E.formatFloat(E.hourlyReverseCalc(1100, 50000).decimalHours), '45.4545454545');
throwsMsg('hourly reverse zero wage', () => E.hourlyReverseCalc(0, 50000), '時給と目標金額を確認してください');

// v5: body fat (US Navy) + BMI
eq('body fat male example ~16.4%', Math.round(E.bodyFatCalc('male', 178, 38, 85).percent * 10) / 10, 16.4);
eq('body fat female example ~24.9%', Math.round(E.bodyFatCalc('female', 165, 32, 70, 95).percent * 10) / 10, 24.9);
eq('BMI 170cm 65kg', Math.round(E.bmiCalc(170, 65).bmi * 10) / 10, 22.5);
throwsMsg('body fat waist<=neck', () => E.bodyFatCalc('male', 170, 90, 85), '測定値を確認してください');
throwsMsg('BMI zero height', () => E.bmiCalc(0, 65), '身長と体重を確認してください');

// v5: warikan (parts always sum to total)
eq('warikan 10000/3 unit100', E.warikanCalc(10000, 3, 100, 0), { perPerson: 3400, organizer: 3200, people: 3 });
eq('warikan organizer extra 1000', E.warikanCalc(10000, 3, 100, 1000), { perPerson: 3000, organizer: 4000, people: 3 });
eq('warikan exact split', E.warikanCalc(9000, 3, 100, 0), { perPerson: 3000, organizer: 3000, people: 3 });
eq('warikan one person', E.warikanCalc(5000, 1, 100, 0).organizer, 5000);
throwsMsg('warikan zero people', () => E.warikanCalc(10000, 0, 100, 0), '金額と人数を確認してください');
throwsMsg('warikan unit too big', () => E.warikanCalc(1000, 3, 1000, 0), '端数の単位が大きすぎます');

// v6: 漢数字・大字・領収書
eq('kansuji 0', E.kansujiText('0'), { kanji: '零', daiji: '零', receipt: '金零円也' });
eq('kansuji 1', E.kansujiText('1').kanji, '一');
eq('kansuji 10', E.kansujiText('10'), { kanji: '十', daiji: '壱拾', receipt: '金壱拾円也' });
eq('kansuji 11', E.kansujiText('11').kanji, '十一');
eq('kansuji 100', E.kansujiText('100').kanji, '百');
eq('kansuji 101', E.kansujiText('101').daiji, '壱佰壱');
eq('kansuji 1000', E.kansujiText('1000').kanji, '千');
eq('kansuji 10000', E.kansujiText('10000'), { kanji: '一万', daiji: '壱萬', receipt: '金壱萬円也' });
eq('kansuji 12345678', E.kansujiText('12,345,678').kanji, '千二百三十四万五千六百七十八');
eq('kansuji 12345678 daiji', E.kansujiText('12345678').daiji, '壱仟弐佰参拾肆萬伍仟陸佰漆拾捌');
eq('kansuji 100000000', E.kansujiText('100000000').kanji, '一億');
eq('kansuji 2178 receipt', E.kansujiText('2178').receipt, '金弐仟壱佰漆拾捌円也');
eq('kansuji negative', E.kansujiText('-7'), { kanji: 'マイナス七', daiji: 'マイナス漆', receipt: null });
eq('kansuji decimal', E.kansujiText('1.5'), { kanji: '一点五', daiji: '壱点伍', receipt: null });
eq('kansuji 10000000000000000 京', E.kansujiText('10000000000000000').kanji, '一京');
throwsMsg('kansuji junk', () => E.kansujiText('abc'), '漢数字で表示できません');

// v6: お釣り
eq('otsuri 10000-3780', E.otsuriCalc(3780, 10000),
  { change: 6220, breakdown: [
    { denom: 5000, count: 1 }, { denom: 1000, count: 1 },
    { denom: 100, count: 2 }, { denom: 10, count: 2 }] });
eq('otsuri exact payment', E.otsuriCalc(1000, 1000), { change: 0, breakdown: [] });
eq('otsuri breakdown sums', E.otsuriCalc(1, 10000).breakdown
  .reduce((s, b) => s + b.denom * b.count, 0), 9999);
throwsMsg('otsuri insufficient', () => E.otsuriCalc(1000, 500), 'お預かり金額が不足しています');
throwsMsg('otsuri decimal yen', () => E.otsuriCalc(100.5, 1000), '金額は1円単位で入力してください');
throwsMsg('otsuri negative', () => E.otsuriCalc(-1, 1000), '金額を確認してください');

// v6: 学年 (Apr 1 / Apr 2 boundary)
eq('school Apr1 birth enters with older cohort',
  E.schoolYears('2019-04-01', '2026-12-23').elementaryEntry, 2025);
eq('school Apr2 birth enters next year',
  E.schoolYears('2019-04-02', '2026-12-23').elementaryEntry, 2026);
eq('school Jan birth', E.schoolYears('2020-01-15', '2026-12-23').elementaryEntry, 2026);
eq('school current grade', E.schoolYears('2019-04-02', '2026-12-23').current, '小学1年生');
eq('school junior high', E.schoolYears('2013-06-01', '2026-12-23').current, '中学1年生');
eq('school stages', E.schoolYears('2019-04-02', '2026-12-23'),
  { elementaryEntry: 2026, elementaryGrad: 2032, juniorEntry: 2032, juniorGrad: 2035,
    highEntry: 2035, highGrad: 2038, universityEntry: 2038, universityGrad: 2042,
    current: '小学1年生' });
eq('school before entry', E.schoolYears('2023-05-01', '2026-12-23').current, '未就学（入学前）');

// v6: history search
const histSample = [
  { expr: '1980 税込', result: '2,178', memo: '家賃' },
  { expr: '200+10%', result: '220', memo: '' },
  { expr: '50+2,178', result: '2,228', memo: '食費' },
];
eq('history search memo', E.filterHistory(histSample, '家賃').length, 1);
eq('history search result', E.filterHistory(histSample, '220').length, 1);
eq('history search expr', E.filterHistory(histSample, '税込').length, 1);
eq('history search empty = all', E.filterHistory(histSample, '').length, 3);
eq('history search no match', E.filterHistory(histSample, 'xyz').length, 0);

// v6: 音声入力 parser
eq('voice 35x12 words', E.parseVoiceExpression('さんじゅうごかけるじゅうに'), '35*12');
eq('voice 120+30 words', E.parseVoiceExpression('ひゃくにじゅうたすさんじゅう'), '120+30');
eq('voice kanji 千二百円', E.parseVoiceExpression('千二百円'), '1200');
eq('voice digits + word op', E.parseVoiceExpression('35かける12'), '35*12');
eq('voice decimal', E.parseVoiceExpression('いちてんごたすに'), '1.5+2');
eq('voice percent', E.parseVoiceExpression('200円たす10パーセント'), '200+10%');
eq('voice man', E.parseVoiceExpression('にまんさんぜんひくごひゃく'), '23000-500');
eq('voice evaluates', ev(E.parseVoiceExpression('さんじゅうごかけるじゅうに')), '420');
throwsMsg('voice junk', () => E.parseVoiceExpression('こんにちは'), '聞き取れませんでした');

console.log('\n' + pass + ' passed, ' + fail + ' failed, ' + (pass + fail) + ' total');
process.exit(fail ? 1 : 0);
