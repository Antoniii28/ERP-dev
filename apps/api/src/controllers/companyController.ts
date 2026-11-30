import type { NextFunction, Response } from 'express';

import { scopedCompanyId, type AuthRequest } from '../middlewares/auth.js';
import { AuthorizationError } from '../middlewares/errorHandler.js';
import { ensureBaseRoles } from '../services/roleTemplates.js';
import { writeAudit } from '../services/auditService.js';
import * as companies from '../services/companyService.js';

export const listCompanies = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try { res.json({ success: true, data: req.auth?.companyId ? [await companies.getCompany(req.auth.companyId)] : await companies.listCompanies(), message: 'Empresas obtenidas' }); }
  catch (e) { next(e); }
};

export const createCompany = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try { if(req.auth?.companyId) throw new AuthorizationError('Solo un administrador de plataforma puede crear empresas'); const item=await companies.createCompany(req.body); await writeAudit({actorId:req.auth!.userId,action:'company.create',entityType:'Company',entityId:item._id,metadata:{name:item.name}});
    // Cada empresa nace con sus roles base (de empresa, sin «*»): así se pueden dar de alta usuarios de inmediato.
    const roles = await ensureBaseRoles(String(item._id), req.auth!).catch((error: unknown) => { console.error('No se crearon los roles base:', error instanceof Error ? error.message : error); return null; });
    res.status(201).json({ success: true, data:item, message: roles?.created.length ? 'Empresa creada con sus roles base' : 'Empresa creada' }); }
  catch (e) { next(e); }
};

export const updateCompany = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try { const id=scopedCompanyId(req,String(req.params.id)); if(!id) throw new AuthorizationError(); const item=await companies.updateCompany(id, req.body); await writeAudit({actorId:req.auth!.userId,companyId:id,action:'company.update',entityType:'Company',entityId:id,metadata:{fields:Object.keys(req.body)}}); res.json({ success: true, data:item, message: 'Empresa actualizada' }); }
  catch (e) { next(e); }
};
