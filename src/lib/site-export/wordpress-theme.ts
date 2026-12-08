// A website as a WordPress theme. The design comes over as it looks; every line of text on the front page can be changed
// in WordPress under Appearance, then Customize, then Page words. Other pages and posts use a plain matching template.
import { decode } from '../wordpress/read'
import { siteScript, type Owner } from './clean'
import type { Snapshot } from './snapshot'

const MAX_TEXTS = 400

/** A PHP single-quoted string: only the backslash and the quote mean anything inside it. */
const php = (s: string) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`
const attr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')

/** Swaps each piece of visible text for a setting the owner can change. */
export function editableText(body: string): { template: string; texts: string[] } {
  const texts: string[] = []
  let skip = 0
  const template = body.split(/(<[^>]+>)/).map(part => {
    if (part.startsWith('<')) {
      if (/^<(style|svg)\b/i.test(part) && !part.endsWith('/>')) skip += 1
      else if (/^<\/(style|svg)\b/i.test(part)) skip = Math.max(0, skip - 1)
      return part
    }
    const words = part.trim()
    if (skip || texts.length >= MAX_TEXTS || !/[\p{L}\p{N}]/u.test(words)) return part
    texts.push(decode(words))
    const lead = part.slice(0, part.indexOf(words))
    return `${lead}<?php wyber_text(${texts.length}); ?>${part.slice(lead.length + words.length)}`
  }).join('')
  return { template, texts }
}

export function wordPressTheme(name: string, snapshot: Snapshot, owner: Owner): Record<string, string> {
  const title = name.replace(/[\r\n*]+/g, ' ').trim().slice(0, 60) || 'WyberAi site'
  const { template, texts } = editableText(snapshot.body)
  const fonts = snapshot.fonts.map(u => `<link rel="stylesheet" href="${attr(u)}">`).join('\n')
  const head = (extra: string) => `<!DOCTYPE html>
<html <?php language_attributes(); ?>>
<head>
<meta charset="<?php bloginfo('charset'); ?>">
<meta name="viewport" content="width=device-width, initial-scale=1">
${fonts}
<?php wp_head(); ?>
</head>
<body <?php body_class(${extra}); ?>>
<?php wp_body_open(); ?>
`
  const foot = `\n<?php wp_footer(); ?>\n</body>\n</html>\n`

  return {
    'style.css': `/*\nTheme Name: ${title}\nDescription: Made with WyberAi.\nVersion: 1.0\nRequires at least: 6.0\nRequires PHP: 7.4\n*/\n\n${snapshot.css}\n\n/* WordPress's own top bar, seen only by a signed-in owner, must not cover the site's menu. */\n.admin-bar header.fixed, .admin-bar header.sticky, .admin-bar header.absolute { top: 32px; }\n@media (max-width: 782px) { .admin-bar header.fixed, .admin-bar header.sticky, .admin-bar header.absolute { top: 46px; } }\n`,
    'front-page.php': `<?php if (!defined('ABSPATH')) exit; ?>\n${head("'wyber-front'")}${template}${foot}`,
    'index.php': `<?php if (!defined('ABSPATH')) exit; ?>
${head("'wyber-page'")}<main style="max-width:48rem;margin:0 auto;padding:3rem 1.25rem">
  <p><a href="<?php echo esc_url(home_url('/')); ?>"><?php bloginfo('name'); ?></a></p>
  <?php if (have_posts()) : while (have_posts()) : the_post(); ?>
    <article style="margin-top:2.5rem">
      <h1 style="font-size:2rem;line-height:1.2"><a href="<?php the_permalink(); ?>"><?php the_title(); ?></a></h1>
      <div style="margin-top:1rem;line-height:1.7"><?php the_content(); ?></div>
    </article>
  <?php endwhile; else : ?>
    <p>Nothing here yet.</p>
  <?php endif; ?>
</main>${foot}`,
    'functions.php': `<?php
if (!defined('ABSPATH')) exit;

function wyber_defaults() {
  return array(
${texts.map((t, i) => `    ${i + 1} => ${php(t)},`).join('\n')}
  );
}

function wyber_text($n) {
  $defaults = wyber_defaults();
  echo esc_html(get_theme_mod('wyber_text_' . $n, $defaults[$n]));
}

add_action('after_setup_theme', function () {
  add_theme_support('title-tag');
});

add_action('wp_enqueue_scripts', function () {
  wp_enqueue_style('wyber-style', get_stylesheet_uri(), array(), '1.0');
  wp_enqueue_script('wyber-site', get_template_directory_uri() . '/site.js', array(), '1.0', true);
});

add_action('customize_register', function ($customize) {
  $customize->add_section('wyber_words', array('title' => 'Page words', 'priority' => 20));
  foreach (wyber_defaults() as $n => $default) {
    $customize->add_setting('wyber_text_' . $n, array('default' => $default, 'sanitize_callback' => 'sanitize_textarea_field'));
    $customize->add_control('wyber_text_' . $n, array(
      'label' => $n . '. ' . wp_trim_words($default, 6),
      'section' => 'wyber_words',
      'type' => strlen($default) > 80 ? 'textarea' : 'text',
    ));
  }
});
`,
    'site.js': siteScript(owner),
    'README.txt': `${title}\n\n1. In WordPress: Appearance, Themes, Add New, Upload Theme, and choose this ZIP.\n2. Activate it. The front page is your site, including its other pages. They are part of the theme, not entries under Pages.\n3. To change any words: Appearance, Customize, Page words.\n\nWhat does not come over: animations that run as you scroll, and a language switch. The enquiry form opens WhatsApp or email with what the visitor typed. Pictures load from where they are kept now.\n`,
  }
}
