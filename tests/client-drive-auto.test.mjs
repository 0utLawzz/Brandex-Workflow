import test from 'node:test';
import assert from 'node:assert/strict';
import {buildAutomaticClientFolderRequest,requireAutomaticFolderReply} from '../lib/client-drive-auto.ts';
const input={client_prefix:'A',client_code:'2',client_name:'CLIENT',city:'CITY'};
test('same A code identities share folder but another prefix does not redirect them',()=>{
 const req=buildAutomaticClientFolderRequest(input,[{client_prefix:'A',client_code:'002',drive_folder_id:'folder-A-123456789'},{client_prefix:'X',client_code:'002',drive_folder_id:'folder-X-123456789'}]);
 assert.equal(req.savedFolderId,'folder-A-123456789');assert.equal(req.clientCode,'002');assert.equal(req.clientPrefix,'A');
 assert.equal(requireAutomaticFolderReply({ok:true,folderId:req.savedFolderId},req.savedFolderId),req.savedFolderId);
 assert.throws(()=>requireAutomaticFolderReply({ok:true,folderId:'other-folder-1234'},req.savedFolderId),/does not match/);
});
test('conflicts, arbitrary IDs and invalid replies are rejected',()=>{
 assert.throws(()=>buildAutomaticClientFolderRequest(input,[{client_prefix:'A',client_code:'002',drive_folder_id:'folder-A-123456789'},{client_prefix:'A',client_code:'2',drive_folder_id:'folder-A-987654321'}]),/conflicting/);
 assert.throws(()=>buildAutomaticClientFolderRequest({...input,drive_folder_id:'arbitrary-folder-123456'},[]),/manually/);
 assert.throws(()=>requireAutomaticFolderReply({ok:true,folderId:null}),/could not be verified/);
 assert.throws(()=>buildAutomaticClientFolderRequest({...input,client_prefix:'B'},[]),/Choose A, N or X/);
});
