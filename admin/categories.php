<?php
// Course categories: two levels. Main categories (Government Exam Preparation, Skill Development) hold
// sub-categories (SSC, Banking … / English Speaking, Interview Preparation …), and courses sit in a sub-category.
declare(strict_types=1);

require __DIR__ . '/../includes/admin-crud.php';
require_once APP_ROOT . '/includes/catalog.php';

// Icon keys must exist in the website's <Icon> set (js/components.jsx). A row's current icon that is not listed
// here is still offered (see $iconOptions), so saving a category never wipes its icon.
const CATEGORY_ICONS = [
    'landmark' => 'Landmark (UPSC / Government)', 'briefcase' => 'Briefcase (SSC / Jobs)', 'bank' => 'Bank (Banking)',
    'building' => 'Building (State exams)', 'presentation' => 'Presentation (Teaching)', 'shield' => 'Shield (Defence)',
    'train' => 'Train (Railway)', 'badge' => 'Badge (Police)', 'target' => 'Target (Foundation)', 'book' => 'Book (Subjects)',
    'graduationCap' => 'Graduation cap', 'grid' => 'Grid (Other)', 'globe' => 'Globe',
    'trendingUp' => 'Trending up (Skill Development)', 'languages' => 'Languages (English Speaking)',
    'messages' => 'Messages (Communication)', 'sparkles' => 'Sparkles (Personality)', 'mic' => 'Microphone (Public Speaking)',
    'users' => 'People (Group skills)', 'layers' => 'Layers', 'calculator' => 'Calculator', 'trophy' => 'Trophy',
];

$editingId = (int) ($_GET['id'] ?? 0);
$iconOptions = function () use ($editingId): array {
    $current = $editingId ? (string) db_value('SELECT icon FROM course_categories WHERE id = ?', [$editingId]) : '';
    return $current !== '' && !isset(CATEGORY_ICONS[$current]) ? CATEGORY_ICONS + [$current => $current . ' (current)'] : CATEGORY_ICONS;
};

/** Main categories [id => name] in catalogue order (the parent choices). */
$mains = db_all('SELECT id, name, slug, (SELECT COUNT(*) FROM course_categories s WHERE s.parent_id = m.id) AS subs
    FROM course_categories m WHERE m.parent_id IS NULL ORDER BY m.sort_order, m.name');
$mainNames = array_column($mains, 'name');

// On-screen tabs: everything, or one main category with its sub-categories.
$tabs = ['all' => 'All · ' . (int) db_value('SELECT COUNT(*) FROM course_categories')];
$tabMainId = [];
foreach ($mains as $m) {
    $tabs[$m['slug']] = $m['name'] . ' · ' . (1 + (int) $m['subs']);
    $tabMainId[$m['slug']] = (int) $m['id'];
}
$tab = current_tab($tabs);
$mainHint = $mainNames ? 'Main category: ' . implode(' or ', $mainNames) . '. Leave empty only to create a new main category.' : 'Leave empty for a main category.';

crud([
    'table' => 'course_categories',
    'title' => 'Course Categories',
    'singular' => 'category',
    'plural' => 'categories',
    'permission' => 'courses.manage',
    'active' => 'categories',
    'subtitle' => 'Two levels: main categories (' . ($mainNames ? implode(', ', $mainNames) : 'e.g. Government Exam Preparation, Skill Development')
        . ') and their sub-categories. Courses belong to a sub-category; they group courses, tests and live classes on the website and in the menu.',
    'tabs' => admin_tabs($tabs, $tab, ['label' => 'Main categories', 'keep' => ['level']]),
    'where' => isset($tabMainId[$tab]) ? 'COALESCE(t.parent_id, t.id) = ?' : '1=1',
    'where_params' => isset($tabMainId[$tab]) ? [$tabMainId[$tab]] : [],
    'per_page' => 100,
    // course_count = courses placed directly in this category; total_count = with its sub-categories' courses (mains).
    'select' => 't.*, p.name AS parent_name,
        (SELECT COUNT(*) FROM courses c WHERE c.category_id = t.id) AS course_count,
        (SELECT COUNT(*) FROM courses c JOIN course_categories cc ON cc.id = c.category_id WHERE cc.id = t.id OR cc.parent_id = t.id) AS total_count,
        (SELECT COUNT(*) FROM course_categories s WHERE s.parent_id = t.id) AS sub_count,
        (SELECT COUNT(*) FROM course_categories s WHERE s.parent_id = t.id AND s.is_active = 1) AS active_sub_count',
    'from' => 'course_categories t LEFT JOIN course_categories p ON p.id = t.parent_id',
    'order' => 'COALESCE(p.sort_order, t.sort_order), COALESCE(t.parent_id, t.id), t.parent_id IS NOT NULL, t.sort_order, t.name',
    'filters' => ['level' => ['col' => "IF(t.parent_id IS NULL, 'main', 'sub')", 'label' => 'Levels', 'all_label' => 'All levels',
        'options' => ['main' => 'Main categories', 'sub' => 'Sub-categories']]],
    'search' => ['t.name', 't.slug'],
    'empty' => ['icon' => 'tag'],
    'columns' => [
        'name' => ['Name', fn($r) => '<div class="d1-main sm"' . ($r['parent_id'] ? ' style="padding-left:18px"' : '') . '><span class="d1-t">'
            . ($r['parent_id'] ? '<span class="muted" aria-hidden="true">↳ </span>' : '') . '<span class="d1-dot" style="border-radius:3px;background:' . e($r['color'] ?: '#cbd5e1') . '"></span>'
            . ($r['parent_id'] ? e($r['name']) : '<strong>' . e($r['name']) . '</strong>') . '</span>'
            . '<div class="d1-sub">' . ($r['parent_id'] ? '<span>Sub-category</span>' : '<span class="badge b-blue">Main</span>') . '<span>/' . e($r['slug']) . '</span>'
            . ($r['parent_name'] ? '<span>in ' . e($r['parent_name']) . '</span>' : '<span>' . plural_n((int) $r['sub_count'], 'sub-category', 'sub-categories') . '</span>') . '</div></div>', 'col-main'],
        'course_count' => ['Courses', function ($r) {
            $isMain = $r['parent_id'] === null;
            $n = (int) ($isMain ? $r['total_count'] : $r['course_count']);
            if (!$n) {
                return '<span class="d1-num">0</span>';
            }
            $href = $isMain ? 'courses.php?main=' . (int) $r['id'] : 'courses.php?category=' . (int) $r['id'];
            $title = $isMain ? 'Courses in all sub-categories of ' . $r['name'] : 'Courses in ' . $r['name'];
            return '<div class="d1-num"><a href="' . e($href) . '" title="' . e($title) . '">' . number_format($n) . '</a>'
                . ($isMain && (int) $r['course_count'] ? '<small title="Placed directly in the main category: move them to a sub-category">' . (int) $r['course_count'] . ' not in a sub-category</small>' : '')
                . ($isMain ? '<small>incl. sub-categories</small>' : '') . '</div>';
        }, 'num'],
        'sort_order' => ['Order', fn($r) => '<span class="d1-num">' . (int) $r['sort_order'] . '</span>', 'num'],
        'is_active' => ['Status', fn($r) => badge($r['is_active'] ? 'active' : 'inactive'), 'col-status'],
    ],
    'can_delete' => fn($r) => (int) $r['course_count'] === 0 && (int) $r['sub_count'] === 0,
    'before_save' => function (array $d, ?array $old) {
        if ($d['parent_id'] !== null) {
            if ($old && (int) $d['parent_id'] === (int) $old['id']) {
                throw new CrudError(['parent_id' => 'A category cannot be its own parent.']);
            }
            if (db_value('SELECT parent_id FROM course_categories WHERE id = ?', [$d['parent_id']])) {
                throw new CrudError(['parent_id' => 'Choose a main category: a sub-category cannot have sub-categories of its own.']);
            }
            if ($old && db_value('SELECT 1 FROM course_categories WHERE parent_id = ?', [$old['id']])) {
                throw new CrudError(['parent_id' => 'This is a main category with sub-categories, so it must stay a main category.']);
            }
        }
        // Switching off a main category hides its whole section, so its sub-categories are switched off first (on purpose).
        if ($old && $d['parent_id'] === null && !(int) $d['is_active'] && (int) $old['is_active']) {
            $active = db_all('SELECT name FROM course_categories WHERE parent_id = ? AND is_active = 1 ORDER BY sort_order, name', [$old['id']]);
            if ($active) {
                $names = array_column($active, 'name');
                throw new CrudError(['is_active' => 'Switch off its active sub-categories first.'],
                    'This main category still has ' . plural_n(count($names), 'active sub-category', 'active sub-categories') . ' ('
                    . implode(', ', array_slice($names, 0, 6)) . (count($names) > 6 ? ' …' : '') . '). Switch those off first, then switch off the main category.');
            }
        }
        return $d;
    },
    'fields' => [
        'name' => ['label' => 'Name', 'required' => true, 'max' => 100],
        'parent_id' => ['label' => 'Main category (leave empty for a main category)', 'type' => 'select', 'hint' => $mainHint,
            'options' => fn() => options_from('SELECT id, name AS label FROM course_categories WHERE parent_id IS NULL ORDER BY sort_order, name')],
        'slug' => ['label' => 'Slug (URL)', 'type' => 'slug', 'from' => 'name', 'required' => true, 'unique' => true],
        'short_name' => ['label' => 'Short name', 'max' => 30, 'hint' => 'Used where space is tight (menu chips, filters).'],
        'icon' => ['label' => 'Icon', 'type' => 'select', 'options' => $iconOptions],
        'color' => ['label' => 'Colour', 'type' => 'color'],
        'sort_order' => ['label' => 'Sort order', 'type' => 'number', 'default' => 0, 'hint' => 'Lowest first, within its main category.'],
        'description' => ['label' => 'Description', 'type' => 'textarea'],
        'intro' => ['label' => 'Category page introduction', 'type' => 'textarea', 'rows' => 5, 'max' => 5000, 'hint' => 'Shown on the category page (/categories/<slug>) under the courses. Plain text, a blank line starts a new paragraph. Only facts you can stand behind.'],
        'seo_title' => ['label' => 'SEO title (category page)', 'max' => 160, 'counter' => '60,70', 'hint' => 'Used on /categories/<slug>. Blank = "<Name> Courses | site name".'],
        'seo_description' => ['label' => 'SEO description', 'max' => 320, 'counter' => '160,320', 'hint' => 'Blank = the description above.'],
        'is_active' => ['label' => 'Active (visible on website)', 'type' => 'checkbox', 'default' => 1,
            'hint' => 'A main category can be switched off only after its sub-categories are switched off.'],
    ],
]);
