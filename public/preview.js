// Read-only editorial examples, rendered ONLY when Supabase is not configured.
const authors = [
 {id:'demo-maya',display_name:'Maya Chen',username:'mayachen',bio:'Design, creativity and the art of paying attention.'},
 {id:'demo-arjun',display_name:'Arjun Mehta',username:'arjunwrites',bio:'Writing about technology, ideas and building things.'},
 {id:'demo-ella',display_name:'Ella Morgan',username:'ellamorgan',bio:'Curiosity, everyday life and things worth remembering.'}
];
const raw=[
 ['demo-1','The quiet art of starting over','On making room for beginnings, embracing uncertainty, and finding beauty in the unfinished.','Creativity',0,0,'The art of beginning','Starting over is often quieter than we expect. It can look like opening a blank notebook, changing a small habit, or choosing to pay attention again.\n\n## Make room for what comes next\n\nThe unfinished is not a failure. It is space. A little room to experiment makes it easier to see what matters.\n\n> Every new page is an invitation.\n\nBegin with one sentence. Give it time to become a story.'],
 ['demo-2','What building things teaches us','A reflection on learning by doing, and why imperfect progress beats a perfect plan.','Technology',1,1,'Make what matters','Building something changes how you see a problem. Each attempt reveals an assumption you did not know you had.\n\n## Start small\n\nCreate the smallest useful version. Share it. Listen. Keep the good parts and improve the rest.\n\nReal progress is a conversation between curiosity and care.'],
 ['demo-3','A slower way to live online','Finding a healthier relationship with the information we consume every day.','Culture',2,2,'A little slower','There is always another screen, another notification, another story. Paying attention to one thing at a time can be a radical act.\n\n## Choose what stays\n\nMake room for writing that stays with you. Read deeply, save generously, and revisit the ideas that change how you think.'],
 ['demo-4','The invisible architecture of good design','Why thoughtful details make digital experiences feel human.','Design',0,3,'The details','Good design often disappears into the experience. A clear label, a useful empty state, and a consistent rhythm make the work feel effortless.\n\n## Care for the small moments\n\nDesign for the person who is tired, distracted, or trying something for the first time.']
];
export const previewAuthors=authors;
export const previewStories=raw.map((r,i)=>({id:r[0],title:r[1],subtitle:r[2],tags:[r[3].toLowerCase()],profiles:authors[r[4]],author_id:authors[r[4]].id,art:r[5],artText:r[6],body:r[7],status:'published',published_at:new Date(Date.UTC(2026,10,22-i)).toISOString(),likes:[{count:0}],comments:[{count:0}]}));
