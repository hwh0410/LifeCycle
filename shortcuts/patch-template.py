"""Complete the classic Reminders action parameters in Cherri's unsigned plist.
Usage: python3 shortcuts/patch-template.py INPUT.shortcut OUTPUT.plist
No credentials are used. Sign the resulting binary plist using Apple's Shortcuts CLI.
"""
import plistlib, sys
from pathlib import Path

doc=plistlib.loads(Path(sys.argv[1]).read_bytes())
actions=doc['WFWorkflowActions']
out={a.get('WFWorkflowActionParameters',{}).get('CustomOutputName'):a['WFWorkflowActionParameters'] for a in actions if a.get('WFWorkflowActionParameters',{}).get('CustomOutputName')}
def ref(name):
    return {'Type':'ActionOutput','OutputName':name,'OutputUUID':out[name]['UUID']}
def attachment(name):
    return {'Value':ref(name),'WFSerializationType':'WFTextTokenAttachment'}
def text(name):
    return {'Value':{'string':'\ufffc','attachmentsByRange':{'{0, 1}':ref(name)}},'WFSerializationType':'WFTextTokenString'}
def setter(name,source,prop,field,value):
    out[name].update({'Mode':'Set','WFContentItemPropertyName':prop,'WFInput':attachment(source),field:value})
out['matches']['WFContentItemFilter']={'WFSerializationType':'WFContentPredicateTableTemplate','Value':{
    'WFActionParameterFilterPrefix':1,'WFContentPredicateBoundedDate':False,
    'WFActionParameterFilterTemplates':[
        {'Operator':4,'Property':'List','Removable':True,'Values':{'Enumeration':{'Value':'LifeCycle','WFSerializationType':'WFStringSubstitutableState'}}},
        {'Operator':8,'Property':'Title','Removable':True,'Values':{'String':'LifeCycle｜','Unit':4}},
        {'Operator':4,'Property':'Is Completed','Removable':True,'Values':{'Bool':False}},
    ]}}
out['matches']['WFContentItemLimitEnabled']=False
out['created'].update({'WFCalendarItemTitle':text('title'),'WFCalendarItemCalendar':'LifeCycle','WFCalendarItemNotes':text('notes'),'WFCalendarItemAlert':False})
setter('createdDated','created','Due Date','WFReminderContentItemDueDate',text('dueDate'))
setter('editedTitle','target','Title','WFReminderContentItemTitle',text('title'))
setter('editedNotes','editedTitle','Notes','WFReminderContentItemNotes',text('notes'))
setter('editedDate','editedNotes','Due Date','WFReminderContentItemDueDate',text('dueDate'))
doc['WFWorkflowTypes']=['WFWorkflowTypeShowInSearch']
Path(sys.argv[2]).write_bytes(plistlib.dumps(doc,fmt=plistlib.FMT_XML,sort_keys=False))
