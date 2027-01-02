type Destination = 'write' | 'explore';
let pending:Destination|null=null;
export function requestWorldEntry(value:Destination){ pending=value; }
export function takeWorldEntry(){ const value=pending; pending=null; return value; }
