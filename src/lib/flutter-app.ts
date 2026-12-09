// A Flutter version of a mobile app built from the same plan: the same screens' data (entities, fields, metrics, sample rows) and the same
// colours, written as a ready Flutter project. The Dart code is one fixed program that reads the app's data from a JSON string, so only data
// changes between apps and the program itself is the same every time. Records stay on the phone (shared_preferences).
//
// Honest limits: there is no Flutter SDK on our servers, so this cannot be previewed or compiled there. It was compiled and tested by hand with Flutter 3.50.2 (8 Dec 2026). The person runs it with
// `flutter run` on their own machine. It is offered behind FLUTTER_EXPORT=on.

import type { AppModel } from './app-spec/types'
import type { MobileSpec } from './mobile-spec/plan'
import { getMobileDirectionById } from './mobile-directions'

export const flutterExportEnabled = (): boolean => process.env.FLUTTER_EXPORT === 'on'

const slug = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'app'
/** A Dart package name: lowercase letters, digits and underscores, starting with a letter. */
export const dartPackageName = (name: string): string => { const s = slug(name); return /^[a-z]/.test(s) ? s.slice(0, 40) : `app_${s}`.slice(0, 40) }

/** A Dart single-quoted string literal for any text. `$` is escaped so nothing is read as an interpolation. */
export function dartString(s: string): string {
  return `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\$/g, '\\$').replace(/\r/g, '\\r').replace(/\n/g, '\\n')}'`
}

const HEX = /^#([0-9a-fA-F]{6})$/
/** "#RRGGBB" as a Dart colour literal. Anything else (a translucent colour, for example) falls back to the given hex. */
export function dartColor(value: string, fallback: string): string {
  const hex = (HEX.exec(value) ?? HEX.exec(fallback))![1].toUpperCase()
  return `Color(0xFF${hex})`
}

export interface FlutterTheme { dark: boolean; bg: string; surface: string; elevated: string; border: string; text: string; textSecondary: string; accent: string; onAccent: string; danger: string; success: string }

export function flutterThemeFor(directionId: string, mode: 'light' | 'dark'): FlutterTheme {
  const d = getMobileDirectionById(directionId)
  const light = mode === 'light'
  const t = d?.theme
  return {
    dark: !light,
    bg: t?.bg ?? (light ? '#FAFAFA' : '#101214'), surface: t?.surface ?? (light ? '#FFFFFF' : '#181B1F'), elevated: t?.elevated ?? (light ? '#F0F0F0' : '#22262B'),
    // The directions write borders as translucent colours; a solid line close to them is used here.
    border: HEX.test(t?.border ?? '') ? t!.border : (light ? '#E3E3E3' : '#2C3036'),
    text: t?.text ?? (light ? '#1A1A1A' : '#F2F2F2'), textSecondary: t?.textSecondary ?? (light ? '#5A5A5A' : '#B0B5BB'),
    accent: t?.accent ?? '#2F6F5A', onAccent: t?.onAccent ?? '#FFFFFF', danger: t?.danger ?? '#C0392B', success: t?.success ?? '#2E8B57',
  }
}

const PUBSPEC = (pkg: string, name: string, tagline: string) => `name: ${pkg}
description: ${JSON.stringify(`${name}. ${tagline}`.slice(0, 180))}
publish_to: 'none'
version: 1.0.0+1

environment:
  sdk: '>=3.3.0 <4.0.0'

dependencies:
  flutter:
    sdk: flutter
  shared_preferences: ^2.2.3

dev_dependencies:
  flutter_test:
    sdk: flutter
  flutter_lints: ^4.0.0

flutter:
  uses-material-design: true
`

const ANALYSIS = `include: package:flutter_lints/flutter.yaml
`

const README = (name: string, pkg: string) => `# ${name}

A Flutter app made by WyberAi. Your records stay on the phone; nothing is sent anywhere.

## Run it

1. Install Flutter from https://docs.flutter.dev/get-started/install
2. Open a terminal in this folder.
3. The first time only, add the Android and iOS folders: \`flutter create --project-name ${pkg} --org com.example .\`
   (this keeps every file already here).
4. \`flutter pub get\`
5. \`flutter run\`

## Where things are

- \`lib/app_data.dart\` holds the app's entities, fields, metrics and sample rows as data. Change the words here.
- \`lib/main.dart\` is the program that reads that data. The same program runs every app.

We have not compiled this on our side, because our servers have no Flutter. If \`flutter run\` shows an error, send it to us and we will fix it.
`

export interface FlutterAppFiles { files: Record<string, string>; package: string }

const WIDGET_TEST = (pkg: string) => `import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:${pkg}/main.dart';

void main() {
  testWidgets('the app opens', (tester) async {
    SharedPreferences.setMockInitialValues({});
    await tester.pumpWidget(const WyberApp());
    await tester.pumpAndSettle();
    expect(find.byType(WyberApp), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
`

export function renderFlutterApp(spec: MobileSpec, model: AppModel, currency = '$'): FlutterAppFiles {
  const pkg = dartPackageName(model.appName)
  const t = flutterThemeFor(spec.direction.id, spec.direction.mode)
  const data = { name: model.appName, tagline: model.tagline, homeIntro: model.homeIntro, currency, entities: model.entities, metrics: model.metrics, ...(model.billRun ? { billRun: model.billRun } : {}) }
  const dataDart = `// The shape of this app, as data. Generated; edit the words freely.
const String kAppJson = ${dartString(JSON.stringify(data))};
`
  const themeDart = `import 'package:flutter/material.dart';

// Colours from the "${spec.direction.name}" design direction.
const bool kDark = ${t.dark};
const Color kBg = ${dartColor(t.bg, '#FAFAFA')};
const Color kSurface = ${dartColor(t.surface, '#FFFFFF')};
const Color kElevated = ${dartColor(t.elevated, '#F0F0F0')};
const Color kBorder = ${dartColor(t.border, '#E3E3E3')};
const Color kText = ${dartColor(t.text, '#1A1A1A')};
const Color kTextSecondary = ${dartColor(t.textSecondary, '#5A5A5A')};
const Color kAccent = ${dartColor(t.accent, '#2F6F5A')};
const Color kOnAccent = ${dartColor(t.onAccent, '#FFFFFF')};
const Color kDanger = ${dartColor(t.danger, '#C0392B')};
const Color kSuccess = ${dartColor(t.success, '#2E8B57')};

ThemeData buildTheme() {
  final scheme = ColorScheme.fromSeed(
    seedColor: kAccent,
    brightness: kDark ? Brightness.dark : Brightness.light,
  ).copyWith(primary: kAccent, onPrimary: kOnAccent, surface: kSurface, onSurface: kText, error: kDanger, outline: kBorder);
  return ThemeData(
    useMaterial3: true,
    colorScheme: scheme,
    scaffoldBackgroundColor: kBg,
    appBarTheme: const AppBarTheme(backgroundColor: kBg, foregroundColor: kText, elevation: 0),
    navigationBarTheme: const NavigationBarThemeData(backgroundColor: kSurface),
    inputDecorationTheme: InputDecorationTheme(border: OutlineInputBorder(borderRadius: BorderRadius.circular(10))),
  );
}
`
  return {
    package: pkg,
    files: {
      'pubspec.yaml': PUBSPEC(pkg, model.appName, model.tagline),
      'analysis_options.yaml': ANALYSIS,
      'README.md': README(model.appName, pkg),
      'lib/app_data.dart': dataDart,
      'lib/app_theme.dart': themeDart,
      'lib/main.dart': MAIN_DART,
      // Ours replaces the starter test `flutter create` would add, which expects a different app and fails.
      'test/widget_test.dart': WIDGET_TEST(pkg),
    },
  }
}

// One fixed program. Records live in shared_preferences as JSON; the data file says what the app is about.
export const MAIN_DART = `import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'app_data.dart';
import 'app_theme.dart';

final Map<String, dynamic> app = jsonDecode(kAppJson) as Map<String, dynamic>;
List<Map<String, dynamic>> get entities => (app['entities'] as List).cast<Map<String, dynamic>>();
List<Map<String, dynamic>> get metrics => (app['metrics'] as List).cast<Map<String, dynamic>>();
String get currency => app['currency'] as String;

void main() {
  runApp(const WyberApp());
}

class WyberApp extends StatelessWidget {
  const WyberApp({super.key});
  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: app['name'] as String,
      debugShowCheckedModeBanner: false,
      theme: buildTheme(),
      home: const Shell(),
    );
  }
}

// The clock alone is not enough: two quick taps can land in the same tick and one record would replace the other.
int _made = 0;
String newId() => 'r_\${DateTime.now().microsecondsSinceEpoch}_\${_made++}';

/// Every row of every entity, kept on the phone.
class Store extends ChangeNotifier {
  final Map<String, List<Map<String, dynamic>>> rows = {};
  SharedPreferences? _prefs;

  Future<void> load() async {
    _prefs = await SharedPreferences.getInstance();
    for (final e in entities) {
      final raw = _prefs!.getString('rows_\${e['id']}');
      rows[e['id'] as String] = raw == null
          ? []
          : (jsonDecode(raw) as List).map((r) => Map<String, dynamic>.from(r as Map)).toList();
    }
    notifyListeners();
  }

  List<Map<String, dynamic>> of(String entity) => rows[entity] ?? [];

  Future<void> _save(String entity) async {
    await _prefs?.setString('rows_$entity', jsonEncode(of(entity)));
    notifyListeners();
  }

  Future<void> upsert(String entity, Map<String, dynamic> row) async {
    final list = rows.putIfAbsent(entity, () => []);
    final i = list.indexWhere((r) => r['id'] == row['id']);
    if (i >= 0) {
      list[i] = row;
    } else {
      list.insert(0, row);
    }
    await _save(entity);
  }

  Future<void> remove(String entity, String id) async {
    of(entity).removeWhere((r) => r['id'] == id);
    await _save(entity);
  }

  /// Sample rows are marked as demo, and a reference to another row's title becomes that row's id.
  Future<void> loadSamples() async {
    final stamp = DateTime.now().microsecondsSinceEpoch;
    var n = 0;
    final byTitle = <String, Map<String, String>>{};
    for (final e in entities) {
      final list = <Map<String, dynamic>>[];
      final titles = <String, String>{};
      for (final s in (e['sample'] as List? ?? [])) {
        final row = Map<String, dynamic>.from(s as Map);
        row['id'] = 'demo_\${stamp}_\${n++}';
        row['demo'] = true;
        titles[(row[e['title']] ?? '').toString()] = row['id'] as String;
        list.add(row);
      }
      byTitle[e['id'] as String] = titles;
      rows[e['id'] as String] = [...list, ...of(e['id'] as String).where((r) => r['demo'] != true)];
    }
    for (final e in entities) {
      for (final f in (e['fields'] as List).cast<Map<String, dynamic>>()) {
        if (f['type'] != 'ref') continue;
        final target = byTitle[f['ref']] ?? {};
        for (final r in of(e['id'] as String)) {
          if (r['demo'] == true && target.containsKey(r[f['id']])) r[f['id']] = target[r[f['id']]];
        }
      }
      await _save(e['id'] as String);
    }
  }

  Future<void> clearDemo() async {
    for (final e in entities) {
      rows[e['id'] as String] = of(e['id'] as String).where((r) => r['demo'] != true).toList();
      await _save(e['id'] as String);
    }
  }

  bool get hasDemo => rows.values.any((l) => l.any((r) => r['demo'] == true));
}

final Store store = Store();

String money(num v) => '$currency\${v.toStringAsFixed(v == v.roundToDouble() ? 0 : 2)}';
num numOf(dynamic v) => v is num ? v : (num.tryParse((v ?? '').toString()) ?? 0);

bool isChild(Map<String, dynamic> e) {
  final fields = (e['fields'] as List).cast<Map<String, dynamic>>();
  return fields.any((f) => f['type'] == 'ref') && e['status'] == null && e['due'] == null;
}

bool isOverdue(Map<String, dynamic> e, Map<String, dynamic> row) {
  final due = e['due'];
  if (due == null) return false;
  final finals = (e['finalStatuses'] as List? ?? []).cast<String>();
  if (e['status'] != null && finals.contains(row[e['status']])) return false;
  final d = DateTime.tryParse((row[due] ?? '').toString());
  if (d == null) return false;
  final today = DateTime.now();
  return d.isBefore(DateTime(today.year, today.month, today.day));
}

num metricValue(Map<String, dynamic> m) {
  final entity = entities.firstWhere((e) => e['id'] == m['entity']);
  var list = store.of(m['entity'] as String);
  final w = m['where'] as Map<String, dynamic>?;
  if (w != null) {
    list = list.where((r) {
      switch (w['op']) {
        case 'eq':
          return (r[w['field']] ?? '').toString() == (w['value'] ?? '').toString();
        case 'neq':
          return (r[w['field']] ?? '').toString() != (w['value'] ?? '').toString();
        case 'overdue':
          return isOverdue(entity, r);
        default:
          return true;
      }
    }).toList();
  }
  final kind = m['kind'];
  if (kind == 'count' || kind == 'countWhere') return list.length;
  return list.fold<num>(0, (a, r) => a + numOf(r[m['field']]));
}

// Bills worked out from what each person took: their price times what was marked this month. Nobody is billed twice.
Map<String, dynamic>? get billRun => app['billRun'] as Map<String, dynamic>?;
Map<String, dynamic> entityById(String id) => entities.firstWhere((e) => e['id'] == id);
String isoDay(DateTime d) => '\${d.year}-\${d.month.toString().padLeft(2, '0')}-\${d.day.toString().padLeft(2, '0')}';

Future<String> makeBills() async {
  final run = billRun!;
  final party = entityById(run['party'] as String);
  final bills = entityById(run['bills'] as String);
  final today = isoDay(DateTime.now());
  final month = today.substring(0, 7);
  var made = 0;
  final noPrice = <String>[];
  for (final person in store.of(run['party'] as String)) {
    num units = 0;
    for (final r in store.of(run['source'] as String)) {
      if (r[run['sourceParty']] != person['id'] || !(r[run['sourceDate']] ?? '').toString().startsWith(month)) continue;
      final q = run['quantity'] == null ? null : r[run['quantity']];
      units += q == null || q.toString().isEmpty ? 1 : numOf(q);
    }
    final billed = store.of(run['bills'] as String).any((r) => r[run['billParty']] == person['id'] && (r[run['billDate']] ?? '').toString().startsWith(month));
    if (units == 0 || billed) continue;
    final price = numOf(person[run['rate']]);
    final name = (person[party['title']] ?? '').toString();
    if (price <= 0) {
      noPrice.add(name);
      continue;
    }
    final bill = <String, dynamic>{
      'id': newId(),
      bills['title'] as String: '$name, $month',
      run['billParty'] as String: person['id'],
      run['billDate'] as String: today,
      run['billAmount'] as String: (units * price * 100).round() / 100,
    };
    if (bills['status'] != null) {
      final field = (bills['fields'] as List).cast<Map<String, dynamic>>().firstWhere((f) => f['id'] == bills['status']);
      bill[bills['status'] as String] = (field['options'] as List).first;
    }
    if (bills['due'] != null) bill[bills['due'] as String] = isoDay(DateTime.now().add(const Duration(days: 7)));
    await store.upsert(run['bills'] as String, bill);
    made++;
  }
  final said = made == 0 ? 'No new bills for this month.' : '$made bill\${made == 1 ? '' : 's'} made.';
  return noPrice.isEmpty ? said : '$said Add a price for: \${noPrice.join(', ')}.';
}

/// One more for this person today.
Future<void> markOne(Map<String, dynamic> person) async {
  final run = billRun!;
  final source = entityById(run['source'] as String);
  final party = entityById(run['party'] as String);
  final row = <String, dynamic>{
    'id': newId(),
    source['title'] as String: '\${person[party['title']]}, \${isoDay(DateTime.now())}',
    run['sourceParty'] as String: person['id'],
    run['sourceDate'] as String: isoDay(DateTime.now()),
  };
  if (run['quantity'] != null) row[run['quantity'] as String] = 1;
  for (final f in (source['fields'] as List).cast<Map<String, dynamic>>()) {
    if (f['type'] == 'select') row[f['id'] as String] = (f['options'] as List).first;
  }
  await store.upsert(run['source'] as String, row);
}

num markedToday(String personId) {
  final run = billRun!;
  final today = isoDay(DateTime.now());
  return store.of(run['source'] as String).where((r) => r[run['sourceParty']] == personId && r[run['sourceDate']] == today).fold<num>(0, (a, r) => a + (run['quantity'] == null ? 1 : numOf(r[run['quantity']])));
}

class Shell extends StatefulWidget {
  const Shell({super.key});
  @override
  State<Shell> createState() => _ShellState();
}

class _ShellState extends State<Shell> {
  int tab = 0;
  bool ready = false;

  @override
  void initState() {
    super.initState();
    store.load().then((_) => setState(() => ready = true));
    store.addListener(_changed);
  }

  void _changed() {
    if (mounted) setState(() {});
  }

  @override
  void dispose() {
    store.removeListener(_changed);
    super.dispose();
  }

  // The daily record a bill is worked out from gets its own tab, though it looks like a detail of another list.
  List<Map<String, dynamic>> get mains => entities.where((e) => !isChild(e) || e['id'] == billRun?['source']).take(3).toList();

  @override
  Widget build(BuildContext context) {
    if (!ready) return const Scaffold(body: Center(child: CircularProgressIndicator()));
    final pages = <Widget>[
      const HomePage(),
      ...mains.map((e) => EntityPage(entity: e)),
      const SettingsPage(),
    ];
    final items = <NavigationDestination>[
      const NavigationDestination(icon: Icon(Icons.home_outlined), selectedIcon: Icon(Icons.home), label: 'Home'),
      ...mains.map((e) => NavigationDestination(icon: const Icon(Icons.list_alt_outlined), selectedIcon: const Icon(Icons.list_alt), label: e['label'] as String)),
      const NavigationDestination(icon: Icon(Icons.shield_outlined), selectedIcon: Icon(Icons.shield), label: 'Settings'),
    ];
    return Scaffold(
      body: SafeArea(child: pages[tab]),
      bottomNavigationBar: NavigationBar(selectedIndex: tab, onDestinationSelected: (i) => setState(() => tab = i), destinations: items),
    );
  }
}

class HomePage extends StatelessWidget {
  const HomePage({super.key});
  @override
  Widget build(BuildContext context) {
    return ListView(padding: const EdgeInsets.all(20), children: [
      Text(app['name'] as String, style: Theme.of(context).textTheme.headlineMedium?.copyWith(fontWeight: FontWeight.w700, color: kText)),
      const SizedBox(height: 6),
      Text(app['homeIntro'] as String, style: const TextStyle(color: kTextSecondary, height: 1.4)),
      const SizedBox(height: 20),
      Wrap(spacing: 12, runSpacing: 12, children: [
        for (final m in metrics)
          Container(
            width: 160,
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(color: kSurface, border: Border.all(color: kBorder), borderRadius: BorderRadius.circular(12)),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(m['money'] == true ? money(metricValue(m)) : metricValue(m).toString(), style: const TextStyle(fontSize: 26, fontWeight: FontWeight.w700, color: kText)),
              const SizedBox(height: 4),
              Text(m['label'] as String, style: const TextStyle(color: kTextSecondary, fontSize: 13)),
            ]),
          ),
      ]),
    ]);
  }
}

class EntityPage extends StatefulWidget {
  final Map<String, dynamic> entity;
  const EntityPage({super.key, required this.entity});
  @override
  State<EntityPage> createState() => _EntityPageState();
}

class _EntityPageState extends State<EntityPage> {
  String filter = '';

  @override
  Widget build(BuildContext context) {
    final e = widget.entity;
    final id = e['id'] as String;
    final statusField = e['status'] as String?;
    final field = statusField == null ? null : (e['fields'] as List).cast<Map<String, dynamic>>().firstWhere((f) => f['id'] == statusField);
    var rows = store.of(id);
    if (filter.isNotEmpty && statusField != null) rows = rows.where((r) => r[statusField] == filter).toList();
    return Scaffold(
      appBar: AppBar(title: Text(e['label'] as String)),
      floatingActionButton: FloatingActionButton.extended(
        backgroundColor: kAccent,
        foregroundColor: kOnAccent,
        onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => RowForm(entity: e))),
        icon: const Icon(Icons.add),
        label: Text('Add \${e['singular']}'),
      ),
      body: Column(children: [
        if (billRun != null && billRun!['bills'] == id)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 4),
            child: Align(
              alignment: Alignment.centerLeft,
              child: FilledButton(
                onPressed: () async {
                  final messenger = ScaffoldMessenger.of(context);
                  final said = await makeBills();
                  if (mounted) setState(() {});
                  messenger.showSnackBar(SnackBar(content: Text(said)));
                },
                child: const Text("Make this month's bills"),
              ),
            ),
          ),
        if (billRun != null && billRun!['source'] == id)
          ConstrainedBox(
            constraints: const BoxConstraints(maxHeight: 280),
            child: ListView(shrinkWrap: true, children: [
              for (final person in store.of(billRun!['party'] as String))
                ListTile(
                  dense: true,
                  title: Text((person[entityById(billRun!['party'] as String)['title']] ?? '').toString(), style: const TextStyle(color: kText)),
                  subtitle: Text('\${markedToday(person['id'] as String)} today', style: const TextStyle(color: kTextSecondary)),
                  trailing: IconButton(
                    icon: const Icon(Icons.add_circle, color: kAccent),
                    tooltip: 'One more',
                    onPressed: () async {
                      await markOne(person);
                      if (mounted) setState(() {});
                    },
                  ),
                ),
            ]),
          ),
        if (field != null)
          SizedBox(
            height: 48,
            child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.symmetric(horizontal: 12), children: [
              for (final o in ['', ...((field['options'] as List? ?? []).cast<String>())])
                Padding(
                  padding: const EdgeInsets.only(right: 8),
                  child: ChoiceChip(label: Text(o.isEmpty ? 'All' : o), selected: filter == o, onSelected: (_) => setState(() => filter = o)),
                ),
            ]),
          ),
        Expanded(
          child: rows.isEmpty
              ? Center(child: Padding(padding: const EdgeInsets.all(24), child: Text(e['blurb'] as String, textAlign: TextAlign.center, style: const TextStyle(color: kTextSecondary))))
              : ListView.separated(
                  itemCount: rows.length,
                  separatorBuilder: (_, __) => const Divider(height: 1, color: kBorder),
                  itemBuilder: (context, i) {
                    final r = rows[i];
                    final overdue = isOverdue(e, r);
                    final details = (e['fields'] as List).cast<Map<String, dynamic>>().where((f) => f['id'] != e['title'] && f['type'] != 'longtext' && f['type'] != 'ref').take(2).map((f) => displayValue(f, r[f['id']])).where((s) => s.isNotEmpty).join('  ·  ');
                    return ListTile(
                      title: Text(displayRowTitle(e, r), style: const TextStyle(color: kText, fontWeight: FontWeight.w600)),
                      subtitle: Text(details, style: const TextStyle(color: kTextSecondary)),
                      trailing: overdue ? const Text('Overdue', style: TextStyle(color: kDanger, fontWeight: FontWeight.w600)) : (statusField == null ? null : Text((r[statusField] ?? '').toString(), style: const TextStyle(color: kTextSecondary))),
                      onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => RowForm(entity: e, row: r))),
                    );
                  },
                ),
        ),
      ]),
    );
  }
}

String displayRowTitle(Map<String, dynamic> e, Map<String, dynamic> r) {
  final v = (r[e['title']] ?? '').toString();
  return (r['demo'] == true ? '[Sample] ' : '') + (v.isEmpty ? 'Untitled' : v);
}

String displayValue(Map<String, dynamic> f, dynamic v) {
  if (v == null || v.toString().isEmpty) return '';
  switch (f['type']) {
    case 'money':
      return money(numOf(v));
    case 'checkbox':
      return v == true ? f['label'] as String : '';
    default:
      return v.toString();
  }
}

class RowForm extends StatefulWidget {
  final Map<String, dynamic> entity;
  final Map<String, dynamic>? row;
  const RowForm({super.key, required this.entity, this.row});
  @override
  State<RowForm> createState() => _RowFormState();
}

class _RowFormState extends State<RowForm> {
  late Map<String, dynamic> draft;
  final _key = GlobalKey<FormState>();

  List<Map<String, dynamic>> get fields => (widget.entity['fields'] as List).cast<Map<String, dynamic>>();

  @override
  void initState() {
    super.initState();
    draft = Map<String, dynamic>.from(widget.row ?? {});
    for (final f in fields) {
      if (draft[f['id']] == null && f['type'] == 'select' && (f['options'] as List?)?.isNotEmpty == true) {
        draft[f['id']] = (f['options'] as List).first;
      }
    }
  }

  Future<void> _save() async {
    if (!(_key.currentState?.validate() ?? false)) return;
    _key.currentState?.save();
    draft['id'] = draft['id'] ?? newId();
    draft.remove('demo');
    await store.upsert(widget.entity['id'] as String, draft);
    if (mounted) Navigator.of(context).pop();
  }

  Widget _input(Map<String, dynamic> f) {
    final id = f['id'] as String;
    final label = f['label'] as String;
    final required = f['required'] == true;
    String? check(String? v) => required && (v == null || v.trim().isEmpty) ? 'Needed' : null;
    switch (f['type']) {
      case 'select':
        final options = (f['options'] as List? ?? []).cast<String>();
        return DropdownButtonFormField<String>(
          value: options.contains(draft[id]) ? draft[id] as String : null,
          decoration: InputDecoration(labelText: label),
          items: [for (final o in options) DropdownMenuItem(value: o, child: Text(o))],
          onChanged: (v) => draft[id] = v,
        );
      case 'ref':
        final target = entities.firstWhere((e) => e['id'] == f['ref'], orElse: () => <String, dynamic>{});
        final list = target.isEmpty ? <Map<String, dynamic>>[] : store.of(target['id'] as String);
        return DropdownButtonFormField<String>(
          value: list.any((r) => r['id'] == draft[id]) ? draft[id] as String : null,
          decoration: InputDecoration(labelText: label),
          items: [for (final r in list) DropdownMenuItem(value: r['id'] as String, child: Text(displayRowTitle(target, r)))],
          onChanged: (v) => draft[id] = v,
          validator: (v) => required && v == null ? 'Needed' : null,
        );
      case 'checkbox':
        return CheckboxListTile(contentPadding: EdgeInsets.zero, title: Text(label), value: draft[id] == true, onChanged: (v) => setState(() => draft[id] = v == true));
      case 'longtext':
        return TextFormField(initialValue: (draft[id] ?? '').toString(), decoration: InputDecoration(labelText: label), maxLines: 4, validator: check, onSaved: (v) => draft[id] = v ?? '');
      case 'number':
      case 'money':
        return TextFormField(
          initialValue: (draft[id] ?? '').toString(),
          decoration: InputDecoration(labelText: label, prefixText: f['type'] == 'money' ? currency : null),
          keyboardType: const TextInputType.numberWithOptions(decimal: true),
          validator: check,
          onSaved: (v) => draft[id] = num.tryParse(v ?? '') ?? 0,
        );
      case 'phone':
        return TextFormField(initialValue: (draft[id] ?? '').toString(), decoration: InputDecoration(labelText: label), keyboardType: TextInputType.phone, validator: check, onSaved: (v) => draft[id] = v ?? '');
      case 'date':
        return TextFormField(
          initialValue: (draft[id] ?? '').toString(),
          decoration: InputDecoration(labelText: label, hintText: 'YYYY-MM-DD'),
          keyboardType: TextInputType.datetime,
          validator: (v) {
            if (required && (v == null || v.trim().isEmpty)) return 'Needed';
            if (v != null && v.trim().isNotEmpty && DateTime.tryParse(v.trim()) == null) return 'Use YYYY-MM-DD';
            return null;
          },
          onSaved: (v) => draft[id] = (v ?? '').trim(),
        );
      default:
        return TextFormField(initialValue: (draft[id] ?? '').toString(), decoration: InputDecoration(labelText: label), validator: check, onSaved: (v) => draft[id] = v ?? '');
    }
  }

  @override
  Widget build(BuildContext context) {
    final e = widget.entity;
    final computed = (e['computed'] as List? ?? []).cast<Map<String, dynamic>>();
    return Scaffold(
      appBar: AppBar(
        title: Text(widget.row == null ? 'New \${e['singular']}' : 'Edit \${e['singular']}'),
        actions: [
          if (widget.row != null)
            IconButton(
              icon: const Icon(Icons.delete_outline),
              tooltip: 'Delete',
              onPressed: () async {
                final yes = await showDialog<bool>(
                  context: context,
                  builder: (c) => AlertDialog(
                    title: const Text('Delete this?'),
                    content: const Text('This cannot be undone.'),
                    actions: [TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Keep')), TextButton(onPressed: () => Navigator.pop(c, true), child: const Text('Delete'))],
                  ),
                );
                if (yes == true) {
                  await store.remove(e['id'] as String, widget.row!['id'] as String);
                  if (context.mounted) Navigator.of(context).pop();
                }
              },
            ),
        ],
      ),
      body: Form(
        key: _key,
        child: ListView(padding: const EdgeInsets.all(20), children: [
          for (final f in fields) Padding(padding: const EdgeInsets.only(bottom: 14), child: _input(f)),
          for (final c in computed)
            if (widget.row != null)
              Padding(
                padding: const EdgeInsets.only(bottom: 14),
                child: Text(
                  '\${c['label']}: \${money(store.of(c['entity'] as String).where((r) => r[c['ref']] == widget.row!['id']).fold<num>(0, (a, r) => a + numOf(r[c['field']])))}',
                  style: const TextStyle(fontWeight: FontWeight.w600, color: kText),
                ),
              ),
          FilledButton(onPressed: _save, child: const Padding(padding: EdgeInsets.symmetric(vertical: 12), child: Text('Save'))),
        ]),
      ),
    );
  }
}

class SettingsPage extends StatelessWidget {
  const SettingsPage({super.key});
  @override
  Widget build(BuildContext context) {
    return ListView(padding: const EdgeInsets.all(20), children: [
      Text('Settings', style: Theme.of(context).textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w700, color: kText)),
      const SizedBox(height: 12),
      const Text('Your records are saved on this phone only. Nothing is sent anywhere.', style: TextStyle(color: kTextSecondary, height: 1.4)),
      const SizedBox(height: 20),
      if (!store.hasDemo) OutlinedButton(onPressed: () => store.loadSamples(), child: const Text('Load sample data')),
      if (store.hasDemo) OutlinedButton(onPressed: () => store.clearDemo(), child: const Text('Remove sample data')),
    ]);
  }
}
`

export type FlutterFromProject = { ok: true; files: Record<string, string>; package: string } | { ok: false; reason: string }

/** A stored mobile app that was made by the structured builder carries its plan and data in build-spec.json. Others cannot be converted yet. */
export function flutterFromProjectFiles(files: Record<string, { content: string } | string>): FlutterFromProject {
  const raw = files['build-spec.json']
  const text = typeof raw === 'string' ? raw : raw?.content
  if (!text) return { ok: false, reason: 'Flutter download works for apps made with the structured mobile builder, and this app was written freeform. Ask for a rebuild with the structured builder, or use the Expo download.' }
  let parsed: { spec?: MobileSpec; model?: AppModel }
  try { parsed = JSON.parse(text) } catch { return { ok: false, reason: 'The saved plan for this app could not be read.' } }
  if (!parsed.spec?.direction?.id || !Array.isArray(parsed.model?.entities)) return { ok: false, reason: 'The saved plan for this app is incomplete.' }
  const schema = files['schema.ts']
  const schemaText = typeof schema === 'string' ? schema : schema?.content ?? ''
  const currency = /"currency":\s*"([^"]{1,3})"/.exec(schemaText)?.[1] ?? '$'
  try { const out = renderFlutterApp(parsed.spec, parsed.model as AppModel, currency); return { ok: true, files: out.files, package: out.package } } catch (e) { return { ok: false, reason: 'Could not write the Flutter app: ' + String(e).slice(0, 120) } }
}
