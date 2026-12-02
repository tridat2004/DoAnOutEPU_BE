const test = require('node:test');
const assert = require('node:assert/strict');
const net = require('node:net');
const { InvitationMailService } = require('../src/modules/talent/invitation-mail.service');
test('SMTP sends a single invitation to a local capture server', async () => {
 const saved = {...process.env}; let message = '';
 const server = net.createServer(socket => {
  socket.write('220 local test SMTP\r\n');
  let buffer='', data=false;
  socket.on('data', bytes => {
   buffer += bytes.toString();
   while(buffer.includes('\r\n')) {
    const end=buffer.indexOf('\r\n'), line=buffer.slice(0,end); buffer=buffer.slice(end+2);
    if(data) { if(line==='.') {data=false;socket.write('250 accepted\r\n')} else message+=line+'\n'; continue; }
    if(line.startsWith('EHLO')) socket.write('250 localhost\r\n');
    else if(line==='DATA') { data=true;socket.write('354 send data\r\n'); }
    else if(line==='QUIT') socket.end('221 bye\r\n');
    else socket.write('250 OK\r\n');
   }
  });
 });
 await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
 try {
  Object.assign(process.env,{SMTP_HOST:'127.0.0.1',SMTP_PORT:String(server.address().port),SMTP_SECURE:'false',SMTP_FROM:'test@example.test',APP_WEB_URL:'http://localhost:5173'});
  delete process.env.SMTP_USER; delete process.env.SMTP_PASSWORD;
  await new InvitationMailService().send('invitee@example.test','Test project','a'.repeat(64));
  assert.match(message,/To: invitee@example.test/);
  assert.match(message,/localhost:5173\/invite#token/);
  assert.match(message.replace(/=\n/g,''),/7 days/);
 } finally {
  for(const key of Object.keys(process.env)) if(!(key in saved)) delete process.env[key];
  Object.assign(process.env,saved);
  await new Promise(resolve => server.close(resolve));
 }
});

