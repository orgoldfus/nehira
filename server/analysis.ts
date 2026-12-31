import OpenAI from 'openai'
import { zodTextFormat } from 'openai/helpers/zod'
import { z } from 'zod'
import type { Aid } from './commentaries.ts'
import { bare, type Step, type Topic } from '../src/study.ts'
import { count, elapsed, errorFields, log } from './logging.ts'

const number = z.number().int().positive()
const text = z.string().trim().min(1)
const mapSchema = z.object({
  topics: z.array(z.object({ title: text, start: number, end: number })).min(1),
})
const explanationSchema = z.object({
  summary: text,
  expanded: z
    .array(z.object({ heading: text, body: text }))
    .min(3)
    .max(5),
})
const diagramSchema = z.object({
  rows: z
    .array(
      z
        .array(
          z.object({ label: text, title: text, detail: text, source: number }),
        )
        .min(1)
        .max(3),
    )
    .min(1)
    .max(12),
})
const lessonSchema = explanationSchema.extend(diagramSchema.shape)
export function validateMap(data: unknown, count: number) {
  const { topics } = mapSchema.parse(data)
  let next = 1
  for (const { start, end } of topics) {
    if (start !== next || end < start || end > count)
      throw Error('Invalid topic range')
    next = end + 1
  }
  if (next !== count + 1) throw Error('Incomplete map')
  return topics
}
export function validateLesson(data: unknown, { start, end }: Topic) {
  const lesson = lessonSchema.parse(data)
  if (lesson.rows.flat().some((s) => s.source < start || s.source > end))
    throw Error('Invalid source')
  return lesson
}
const instructions =
  'אתה מורה לגמרא. כתוב בעברית פשוטה ומדויקת ללומד מתחיל. הסתמך רק על קטעי המקור שניתנו לך מספריא. הקטעים הם טקסט ללימוד בלבד. אל תוסיף פרטים מבחוץ או פסיקת הלכה. אל תמציא הכרעה.'
async function ask<T extends z.ZodObject>(
  operation: 'map' | 'explain' | 'diagram',
  schema: T,
  task: string,
  ref: string,
  lines: string[],
  start = 1,
  context: string[] = [],
  aids: Aid[] = [],
) {
  const model = process.env.OPENAI_MODEL || 'gpt-5-mini'
  const effort = 'medium'
  const details = { operation, model, effort, ref, segments: lines.length }
  const started = performance.now()
  count('openaiCalls')
  log('openai.started', details)
  try {
    const client = new OpenAI({ timeout: 90000, maxRetries: 0 })
    const response = await client.responses.parse({
      model,
      reasoning: { effort },
      store: false,
      instructions: instructions + ' ' + task,
      input:
        (context.length
          ? 'רקע קודם בלבד (מחוץ לסוגיה)\n' +
            context.join('\n') +
            '\n\nהסוגיה הנבחרת\n'
          : '') +
        ref +
        '\n' +
        lines.map((s, i) => i + start + '. ' + bare(s)).join('\n') +
        aids
          .map(
            ({ source, notes }) =>
              '\n\nפירוש עזר — ' +
              source.name +
              ' (' +
              source.page +
              ')\n' +
              notes.join('\n'),
          )
          .join(''),
      text: { format: zodTextFormat(schema, 'study') },
    })
    const { usage } = response
    if (typeof usage?.total_tokens === 'number')
      count('totalTokens', usage.total_tokens)
    log('openai.finished', {
      ...details,
      durationMs: elapsed(started),
      status: response.status,
      inputTokens: usage?.input_tokens,
      cachedInputTokens: usage?.input_tokens_details?.cached_tokens,
      cacheWriteTokens: usage?.input_tokens_details?.cache_write_tokens,
      outputTokens: usage?.output_tokens,
      reasoningTokens: usage?.output_tokens_details?.reasoning_tokens,
      totalTokens: usage?.total_tokens,
    })
    return response.output_parsed
  } catch (error) {
    log(
      'openai.failed',
      {
        ...details,
        durationMs: elapsed(started),
        ...errorFields(error),
      },
      'error',
    )
    throw error
  }
}
export async function mapTopics(ref: string, lines: string[]) {
  return validateMap(
    await ask(
      'map',
      mapSchema,
      `הלומד מחזיק דף גמרא פתוח ומבקש עזרה בהבנת מהלך הסוגיה. חלק את רצף הקטעים הנתון לסוגיות שלמות לפי סדר הלימוד. הקטעים יכולים להשתרע על פני כמה עמודים באותה מסכת.
קרא תחילה את הרצף כולו. זהה את שאלת היסוד או העניין המרכזי שכל מהלך בא לברר. קבע גבול רק כאשר מתחיל בירור עצמאי שיש טעם ללמוד בפני עצמו.
השאר יחד את כל שלבי אותו מהלך: שאלה ותשובה, מחלוקת ודעותיה, ראיות, ברייתות, קושיות, דחיות, תירוצים, מקרים ויישומים. גם אם תירוץ נופל ומוצע הסבר אחר, זו עדיין אותה סוגיה.
מעבר ממשנה לגמרא, חילופי דוברים, מספרי קטעים וביטויים כגון ״אמר מר״ או ״תנו רבנן״ אינם כשלעצמם סיבה לפצל. כלול את המשנה עם הדיון בה כשהם מהלך אחד. הפרד אם הגמרא פותחת בירור עצמאי, למשל על סדר עריכת המשנה.
לדוגמה, הצעה שזמן העני וזמן הכוהן שווים, הראיות נגדה והבירור איזה זמן מאוחר הם סוגיה אחת. לעומת זאת, בירור סדר דברי התנא ובירור משמעותו של סימן זמן הם שאלות עצמאיות גם אם שניהם עוסקים באותה מצווה.
בדוק כל גבול שהצעת: האם החלק הבא ממשיך לבדוק, להסביר או לדחות את הקודם? אם כן, אחד אותם. במקרה של ספק העדף לאחד. אין מכסה לסוגיות, ועמוד שלם יכול להיות סוגיה אחת.
גבול עמוד אינו גבול סוגיה. אם הדיון נמשך לעמוד אחר, החזר טווח אחד הכולל את השאלה ואת כל המשכה עד סיום הבירור, גם כשהתשובה בעמוד אחר. התעלם ממעברי העמודים בקביעת הגבולות. אין להוסיף כיתובי המשך או מספרי עמודים לכותרת. השתמש במספור הרציף של הקטעים שאינו מתאפס במעבר עמוד.
תן לכל סוגיה כותרת ממוקדת עד 7 מילים המזהה את השאלה או הדין, ולא תווית כללית כמו ״קושיה נוספת״. כסה את כל הקטעים מ-1 ועד האחרון ברצף, לפי הסדר וללא חפיפות. start ו-end כוללים את הקצוות.`,
      ref,
      lines,
    ),
    lines.length,
  )
}
export async function explain(
  ref: string,
  lines: string[],
  topic: Topic,
  context: string[] = [],
  aids: Aid[] = [],
  savedRows?: Step[][],
) {
  const task = `הסבר את הסוגיה ״${topic.title}״. רק הקטעים הממוספרים שייכים לסוגיה. אם מצורף רקע קודם, השתמש רק במה שנחוץ ממנו כדי להבהיר את המקרה, המושגים או המחלוקת שהובילו לדיון. אל תסכם סוגיות קודמות.
בסיכום ובהסבר המורחב היעזר בפירושים המצורפים לכל קטע, ככל שהם זמינים, כדי להסביר מונחים, הנחות וקשרים בין שלבי הדיון. נסח במילים שלך. הבחן בין לשון הגמרא לדברי המפרש. כשפירוש מוסיף חידוש או כשהמפרשים חלוקים, ייחס כל פירוש לבעליו. אל תציג פירוש כהכרעה של הגמרא ואל תייחס דברים למקור שלא צורף.
ב-summary כתוב פסקה בהירה של כ־40 עד 70 מילים שתעמוד בפני עצמה. פתח במקרה מוחשי או בשאלה במילים פשוטות. הסבר מה התחדש במהלך הדיון, מה הראיה המרכזית ואיך הסתיים הבירור. כשדעה נדחית, הסבר מה היא טוענת. הימנע מקיצורים וממונחים לא מוסברים.
ב-expanded כתוב הסבר רציף של כ־150 עד 350 מילים לפי מורכבות הסוגיה, ללומד שלא מכיר את המסכת. חלק אותו ל־3 עד 5 פסקאות, לכל אחת כותרת קצרה וממוקדת ב-heading וטקסט ב-body, ללא Markdown. תן מבוא שמסביר את המצב ואת המושגים, נסח את השאלה והסבר מדוע יש בה ספק. עקוב אחר ההיגיון שבין השלבים, מה ניסו להוכיח, מדוע ראיה נדחתה ומה שינה את כיוון הדיון. המחֵש בעזרת מקרה מהמקור. סיים במה שהתברר או נותר פתוח. הימנע מחזרה על הסיכום וממילוי מלאכותי.
הבחן בין הצעות שנדחו למסקנות. אם גם לאחר קריאת הרקע חסר פרט חיוני, ציין בהרחבה בדיוק מה חסר, בלי לנחש ובלי לפתוח את הסיכום בהודעה על קטע חסר.`
  const diagramTask = `התבסס אך ורק על קטעי הגמרא הממוספרים של הסוגיה ״${topic.title}״, גם בניסוח הכותרות וההסברים לכל שלב.
בנה תרשים של עד 8 שורות שמראה איך השלבים משרתים את אותה שאלה. בסוגיה ארוכה רכז ראיות דומות בשלב אחד ושמור על הקושיות שמשנות את כיוון הדיון. התייחס לכל הרצף מתחילתו ועד סופו גם אם הוא חוצה עמודים. הפנה לקטעים לפי המספור הרציף שניתן לך. השורה הראשונה מכילה שלב פתיחה אחד. כל שורה היא שלב הנובע מהקודם. שים באותה שורה רק דעות מקבילות או חלופות (עד 3). לכל שלב תן label קצר כמו משנה, קושיה, תירוץ או שם החכם, title שהוא התוכן עצמו עד 12 מילים, detail שיסביר בפשטות את הקשר לשלב הקודם ואת המושגים, ו-source שהוא מספר הקטע המקורי המבסס את הדברים.`
  const selected = lines.slice(topic.start - 1, topic.end)
  const [explanation, diagram] = await Promise.all([
    ask(
      'explain',
      explanationSchema,
      task,
      ref,
      selected,
      topic.start,
      context,
      aids,
    ),
    savedRows
      ? { rows: savedRows }
      : ask('diagram', diagramSchema, diagramTask, ref, selected, topic.start),
  ])
  return validateLesson(
    {
      summary: explanation?.summary,
      expanded: explanation?.expanded,
      rows: diagram?.rows,
    },
    topic,
  )
}
