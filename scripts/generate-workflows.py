import json,uuid,pathlib
dest=pathlib.Path("workflows")
def node(name,typ,version,params,x,y=0,**extra):
 return {"parameters":params,"id":str(uuid.uuid5(uuid.NAMESPACE_URL,"lendloop/"+name)),"name":name,"type":"n8n-nodes-base."+typ,"typeVersion":version,"position":[x,y],**extra}
def flow(name,id,nodes,edges,errors=True):
 settings={"executionOrder":"v1","timezone":"UTC","saveDataSuccessExecution":"none","saveDataErrorExecution":"none","saveManualExecutions":False}
 if errors:settings["errorWorkflow"]="LendLoopErrors01"
 return {"name":name,"id":id,"nodes":nodes,"connections":{a:{"main":[[{"node":b,"type":"main","index":0}]]} for a,b in edges},"active":False,"settings":settings,"pinData":{},"tags":[]}
def save(name,data): (dest/name).write_text(json.dumps(data,indent=2)+"\n")
sign = """const crypto = require('crypto');
const secret = $env.LENDLOOP_CALLBACK_SECRET;
if (!secret || secret.length < 32) throw new Error('Callback secret missing');
function signed(event){
  const body=JSON.stringify(event);
  const timestamp=String(Date.now());
  const signature=crypto.createHmac('sha256',secret).update(timestamp+'.'+body).digest('hex');
  return {json:{body,timestamp,signature}};
}
"""
verify = """const crypto = require('crypto');
const secret = $env.LENDLOOP_WEBHOOK_SECRET;
const callbackSecret = $env.LENDLOOP_CALLBACK_SECRET;
if (!secret || secret.length < 32 || !callbackSecret || callbackSecret.length < 32) throw new Error('Signing keys not configured');
const input=$input.first().json;
const headers=input.headers || {};
const ts=String(headers['x-lendloop-timestamp'] || '');
const digest=String(headers['x-lendloop-signature'] || '');
const payload=input.body?.payload;
if (typeof payload!=='string' || payload.length>2048 || !/^\\d{13}$/.test(ts) || Math.abs(Date.now()-Number(ts))>300000 || !/^[a-f0-9]{64}$/.test(digest)) throw new Error('Invalid signed request');
const expected=crypto.createHmac('sha256',secret).update(ts+'.'+payload).digest();
if (!crypto.timingSafeEqual(expected,Buffer.from(digest,'hex'))) throw new Error('Invalid signature');
const event=JSON.parse(payload);
const kinds=['request.created','request.approved','request.declined','request.returned','request.cancelled'];
if (!kinds.includes(event.kind) || typeof event.loanId!=='string' || event.key!==event.kind+':'+event.loanId) throw new Error('Invalid event');
const body=JSON.stringify({key:event.key,loanId:event.loanId,kind:event.kind});
const timestamp=String(Date.now());
const signature=crypto.createHmac('sha256',callbackSecret).update(timestamp+'.'+body).digest('hex');
// Durable notification is the atomic, user-scoped receipt recorded by Convex.
return [{json:{body,timestamp,signature}}];
"""
def code(name,js,x):return node(name,"code",2,{"jsCode":js},x)
def req(name,path,x):
 return node(name,"httpRequest",4.2,{"method":"POST","url":"={{ $env.CONVEX_SITE_URL + '"+path+"' }}","sendHeaders":True,"headerParameters":{"parameters":[{"name":"X-LendLoop-Timestamp","value":"={{ $json.timestamp }}"},{"name":"X-LendLoop-Signature","value":"={{ $json.signature }}"}]},"sendBody":True,"contentType":"raw","rawContentType":"application/json","body":"={{ $json.body }}","options":{"timeout":15000}},x,retryOnFail=True,maxTries=3,waitBetweenTries=1500)
webhook=node("Request event","webhook",2,{"httpMethod":"POST","path":"lendloop-request","responseMode":"lastNode","options":{}},0,webhookId=str(uuid.uuid5(uuid.NAMESPACE_URL,"lendloop-request-webhook")))
save("01-request-notification.json",flow("LendLoop | Request notification","LendLoopRequest01",[webhook,code("Verify and sign receipt",verify,240),req("Record mock notification","/automation/receipt",480)],[("Request event","Verify and sign receipt"),("Verify and sign receipt","Record mock notification")]))
schedule=node("Daily 09 UTC","scheduleTrigger",1.2,{"rule":{"interval":[{"field":"cronExpression","expression":"0 9 * * *"}]}},0)
prepare=code("Sign daily scan",sign+"return [signed({operation:'overdue'})];",240)
expand=code("Sign overdue receipts",sign+"""const input=$input.first().json;
if (!Array.isArray(input.events)) throw new Error('Malformed overdue response');
return input.events.map(e=>{
 if (e.kind!=='loan.overdue' || typeof e.loanId!=='string' || !/^\\d{4}-\\d{2}-\\d{2}$/.test(e.reminderDay) || e.key!==e.kind+':'+e.loanId+':'+e.reminderDay) throw new Error('Invalid overdue event');
 return signed({key:e.key,loanId:e.loanId,kind:e.kind,reminderDay:e.reminderDay});
});
""",720)
save("02-overdue-reminders.json",flow("LendLoop | Daily overdue reminders","LendLoopOverdue01",[schedule,prepare,req("Fetch overdue loans","/automation/overdue",480),expand,req("Record overdue notifications","/automation/receipt",960)],[("Daily 09 UTC","Sign daily scan"),("Sign daily scan","Fetch overdue loans"),("Fetch overdue loans","Sign overdue receipts"),("Sign overdue receipts","Record overdue notifications")]))
error=node("Workflow error","errorTrigger",1,{},0)
log=code("Record operational error","""const event=$input.first().json;
const record={workflow:event.workflow?.name || 'unknown',executionId:event.execution?.id || 'unknown',occurredAt:new Date().toISOString(),category:'automation_failed'};
console.error(JSON.stringify(record));
return [{json:record}];
""",240)
save("03-error-workflow.json",flow("LendLoop | Operational error log","LendLoopErrors01",[error,log],[("Workflow error","Record operational error")],False))
