import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import * as nodemailer from 'nodemailer';
@Injectable()
export class InvitationMailService {
  assertConfigured() {
    if(!process.env.SMTP_HOST || !process.env.SMTP_FROM || !process.env.APP_WEB_URL) throw new ServiceUnavailableException('Email invitations are not configured. Set SMTP_HOST, SMTP_FROM and APP_WEB_URL.');
    const url=new URL(process.env.APP_WEB_URL);
    if(!['http:','https:'].includes(url.protocol)) throw new ServiceUnavailableException('Invalid application URL');
  }
  async send(email:string, projectName:string, token:string) {
    this.assertConfigured();
    const link=new URL('/invite',process.env.APP_WEB_URL!);link.hash=new URLSearchParams({token}).toString();
    const port=Number(process.env.SMTP_PORT || 587);
    const transport=nodemailer.createTransport({host:process.env.SMTP_HOST,port,secure:process.env.SMTP_SECURE==='true',
      ...(process.env.SMTP_USER ? {auth:{user:process.env.SMTP_USER,pass:process.env.SMTP_PASSWORD}} : {}),
      connectionTimeout:10000,greetingTimeout:10000,socketTimeout:20000});
    try {
      const result=await transport.sendMail({from:process.env.SMTP_FROM,to:email,subject:`Invitation to ${projectName.replace(/[\r\n]/g,' ')}`,
        text:`You have been invited to join ${projectName}.\n\nReview your invitation and suggested skills:\n${link.toString()}\n\nThis invitation expires in 7 days. If you did not expect it, ignore this email.`});
      if(!result.accepted?.length) throw new Error('Recipient rejected');
    } catch { throw new ServiceUnavailableException('The invitation email could not be sent. Check SMTP settings and try again.'); }
    finally { transport.close(); }
  }
}
