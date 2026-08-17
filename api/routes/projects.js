// ============================================================
//  routes/projects.js — ТӨСӨЛ (project / "дугтуй")
//
//  Аялал, хурим, засвар г.м. ЭХЛЭЛ-ТӨГСГӨЛТЭЙ эвентийн зардлыг сарын урсгалаас
//  салгаж, өөрийнх нь ашиг/алдагдал (P&L) болгон харуулна. Гүйлгээ нь ангиллаа
//  ХАДГАЛСААР төсөлд харьяалагдана — ТӨСӨЛ нь АНГИЛАЛ БИШ, ортогонал хэмжүүр.
//
//  Маршрутууд (бүгд /api/projects дор, req.userId-аар тусгаарлагдсан):
//    GET    /            — жагсаалт + тус бүрийн бодит P&L (валют тус бүрээр)
//    GET    /:id         — нэг төсөл + харьяалагдсан гүйлгээ + P&L
//    POST   /            — шинэ төсөл
//    PATCH  /:id         — засах (нэр/төлөв/төлөвлөгөө/огноо/тэмдэглэл)
//    DELETE /:id         — устгах (гүйлгээ УСТАХГҮЙ — салгагдаж сарын урсгалд буцна)
//
//  ⚠️ ҮЛДЭГДЭЛ АРИУН: төсөлд харьяалагдсан гүйлгээ нь /balance ба /balance-history-д
//  ЯГ ӨМНӨХ ШИГЭЭ тоологдоно (мөнгө дансаснаас бодитоор гарсан). Төсөл нь зөвхөн
//  ШИНЖИЛГЭЭНИЙ харагдацыг өөрчилнө — db.js-ийн 4 функц дээр л шүүгдэнэ.
//
//  ⚠️ ВАЛЮТ: P&L нь валют тус бүрээр (manual_ledger/debt_ledger-ийн ижил дүрэм) —
//  backend ХЭЗЭЭ Ч хөрвүүлэхгүй. `planned_*_mnt` нь зөвхөн MNT.
//  ⚠️ ДҮН: бодит дүн нь БҮТЭН `amount` (excluded_amount-ыг үл тооно) — төсөл тэр
//  мөнгийг бодитоор зарцуулсан; өрийн дэвтэр нь тусдаа асуулт.
// ============================================================

import { Router } from 'express';
import { z } from 'zod';
import { logger } from '../logger.js';

const YMD = /^\d{4}-\d{2}-\d{2}$/;

// Төлөвлөсөн дүн — ЗӨВХӨН MNT, сөрөг биш, сонголттой (null = төлөвлөөгүй).
// ⚠️ Хуурамч тоо ХЭЗЭЭ Ч бичихгүй (DEFAULT_SETTINGS.salaryAmount-ийн ижил зарчим):
// төлөвлөөгүй бол null хэвээр, 0 гэж таамаглахгүй.
const PLANNED = z.number({ invalid_type_error: 'төлөвлөсөн дүн нь тоо байх ёстой' })
  .finite().nonnegative('төлөвлөсөн дүн сөрөг байж болохгүй').nullable().optional();

const STATUS = z.enum(['planning', 'active', 'closed'], {
  errorMap: () => ({ message: "status нь 'planning' | 'active' | 'closed' байх ёстой" }),
});

const CreateSchema = z.object({
  name: z.string().trim().min(1, 'name шаардлагатай').max(120),
  status: STATUS.default('planning'),
  plannedExpenseMnt: PLANNED,
  plannedIncomeMnt: PLANNED,
  startDate: z.string().regex(YMD, 'startDate нь YYYY-MM-DD байх ёстой').nullable().optional(),
  endDate: z.string().regex(YMD, 'endDate нь YYYY-MM-DD байх ёстой').nullable().optional(),
  note: z.string().max(500).nullable().optional(),
}).strict();

// PATCH — бүх талбар сонголттой (өгсөнийг Л шинэчилнэ)
const PatchSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  status: STATUS.optional(),
  plannedExpenseMnt: PLANNED,
  plannedIncomeMnt: PLANNED,
  startDate: z.string().regex(YMD, 'startDate нь YYYY-MM-DD байх ёстой').nullable().optional(),
  endDate: z.string().regex(YMD, 'endDate нь YYYY-MM-DD байх ёстой').nullable().optional(),
  note: z.string().max(500).nullable().optional(),
}).strict();

function zodErrors(error) {
  return error.issues.map((i) => ({ field: i.path.join('.') || '(root)', message: i.message }));
}

/** Огнооны дараалал (эхлэл ≤ төгсгөл) — хоёулаа мэдэгдэж байвал л шалгана. */
function dateOrderError(start, end) {
  if (start && end && start > end) return 'startDate нь endDate-аас хойш байж болохгүй';
  return null;
}

export function createProjectsRouter({ db }) {
  const router = Router();

  // ---- GET /api/projects ----
  router.get('/', (req, res) => {
    try {
      return res.status(200).json({ status: 'ok', data: db.listProjects(req.userId) });
    } catch (err) {
      logger.error('GET /projects алдаа', { err: err?.message });
      return res.status(500).json({ status: 'error', error: 'Internal Server Error' });
    }
  });

  // ---- GET /api/projects/:id — төсөл + харьяалагдсан гүйлгээ ----
  router.get('/:id', (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ status: 'error', error: 'id буруу' });
      }
      const project = db.getProject(req.userId, id);
      if (!project) return res.status(404).json({ status: 'error', error: 'Төсөл олдсонгүй' });
      return res.status(200).json({ status: 'ok', project });
    } catch (err) {
      logger.error('GET /projects/:id алдаа', { err: err?.message });
      return res.status(500).json({ status: 'error', error: 'Internal Server Error' });
    }
  });

  // ---- POST /api/projects ----
  router.post('/', (req, res) => {
    try {
      const parsed = CreateSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ status: 'error', error: 'Хүчингүй төсөл', details: zodErrors(parsed.error) });
      }
      const dateErr = dateOrderError(parsed.data.startDate, parsed.data.endDate);
      if (dateErr) return res.status(400).json({ status: 'error', error: dateErr });
      const project = db.addProject(req.userId, parsed.data);
      return res.status(201).json({ status: 'ok', project });
    } catch (err) {
      logger.error('POST /projects алдаа', { err: err?.message });
      return res.status(500).json({ status: 'error', error: 'Internal Server Error' });
    }
  });

  // ---- PATCH /api/projects/:id ----
  router.patch('/:id', (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ status: 'error', error: 'id буруу' });
      }
      const parsed = PatchSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ status: 'error', error: 'Хүчингүй төсөл', details: zodErrors(parsed.error) });
      }
      if (Object.keys(parsed.data).length === 0) {
        return res.status(400).json({ status: 'error', error: 'Шинэчлэх талбар алга' });
      }
      const cur = db.getProject(req.userId, id);
      if (!cur) return res.status(404).json({ status: 'error', error: 'Төсөл олдсонгүй' });
      // Огнооны дараалал — ЗАСВАРЫН ДАРААХ төлөв дээр (нэгийг нь л сольж болно).
      const nextStart = parsed.data.startDate !== undefined ? parsed.data.startDate : cur.startDate;
      const nextEnd = parsed.data.endDate !== undefined ? parsed.data.endDate : cur.endDate;
      const dateErr = dateOrderError(nextStart, nextEnd);
      if (dateErr) return res.status(400).json({ status: 'error', error: dateErr });

      const project = db.updateProject(req.userId, id, parsed.data);
      if (!project) return res.status(404).json({ status: 'error', error: 'Төсөл олдсонгүй' });
      return res.status(200).json({ status: 'ok', project });
    } catch (err) {
      logger.error('PATCH /projects алдаа', { err: err?.message });
      return res.status(500).json({ status: 'error', error: 'Internal Server Error' });
    }
  });

  // ---- DELETE /api/projects/:id ----
  //  Гүйлгээ ХЭЗЭЭ Ч устахгүй — салгагдаж (project_id=NULL) сарын урсгалд буцна.
  //  `detached` нь хэдэн гүйлгээ буцсаныг хэлнэ (UI баталгаажуулалтад).
  router.delete('/:id', (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ status: 'error', error: 'id буруу' });
      }
      const { changes, detached } = db.deleteProject(req.userId, id);
      if (changes === 0) return res.status(404).json({ status: 'error', error: 'Төсөл олдсонгүй' });
      logger.info('Төсөл устгав', { id, detached });
      return res.status(200).json({ status: 'ok', deleted: id, detached });
    } catch (err) {
      logger.error('DELETE /projects алдаа', { err: err?.message });
      return res.status(500).json({ status: 'error', error: 'Internal Server Error' });
    }
  });

  return router;
}

export default createProjectsRouter;
