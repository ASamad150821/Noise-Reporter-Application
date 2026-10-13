import express from 'express';
import { randomUUID } from 'crypto';
import { resolve } from 'path';
import { reportSchema, updateReportSchema } from "../src/schemas/yourDetails";
import { ZodError } from 'zod';
import { Report } from "../src/schemas/yourDetails"
import { ReportUpdate } from '../src/schemas/yourDetails';
import { DatabaseSync } from 'node:sqlite';

const app = express();
app.use(express.json());

const DB_PATH = resolve(process.env.REPORTS_DB_PATH ?? 'server/reports.db');
const db = new DatabaseSync(DB_PATH);

db.exec(`
  CREATE TABLE IF NOT EXISTS reports (
    caseReference TEXT PRIMARY KEY,
    firstName     TEXT NOT NULL,
    lastName      TEXT NOT NULL,
    email         TEXT NOT NULL,
    noiseType     TEXT NOT NULL,
    howLong       TEXT NOT NULL,
    description   TEXT NOT NULL,
    submittedAt   TEXT NOT NULL
  )
`);

function loadReports(): Report[] {
    return db.prepare('SELECT * FROM reports ORDER BY submittedAt').all() as Report[];
}

function insertReport(report: Report) {
    db.prepare(`
        INSERT INTO reports (caseReference, firstName, lastName, email, noiseType, howLong, description, submittedAt)
        VALUES (:caseReference, :firstName, :lastName, :email, :noiseType, :howLong, :description, :submittedAt)
    `).run(report);
}

function loadReport(reportID: string): Report | undefined {
    return db.prepare('SELECT * FROM reports WHERE caseReference = ?').get(reportID) as Report | undefined;
}

function removeReport(reportID: string): boolean {
    const result = db.prepare('DELETE FROM reports WHERE caseReference = ?').run(reportID);
    return result.changes > 0;
}

function updateReport(caseReference: string, changes: ReportUpdate) : Report | undefined {
    const record = loadReport(caseReference);
    if (!record) {
        return undefined;
    }

    const updated = { ...record, ...changes };
    const { submittedAt, ...params } = updated;   // leave out any keys the SQL doesn't use
    const result = db.prepare(`
        UPDATE reports
        SET firstName = :firstName, lastName = :lastName, email = :email,
            noiseType = :noiseType, howLong = :howLong, description = :description
        WHERE caseReference = :caseReference
    `).run(params);
    if(result.changes === 0) {
        return undefined;
    }
    return updated;
}


app.get('/api/health', (_req, res) => 
    {
        res.json({status: "ok"})
    }
);

app.get('/api/readReports', (_req, res) => {
    
    try {
        const reports = loadReports();
        res.status(200).json({
            reports: reports
        })
    } catch( error : any ) {
        res.status(500).json({
            message: "Something unexpected happened. Please Try Again"
        })
    }
})

app.post('/api/SubmitCase', (req, res) => {
    
    try{
        const parsed =  reportSchema.parse(req.body); // express middleware will attach the body of the request onto req.body

        const caseReference = `NR-${randomUUID().slice(0, 8).toUpperCase()}`;
        const report = { ...parsed, caseReference, submittedAt : new Date().toISOString() };
        
        insertReport(report);
        
        console.log("New Report Received", report);
        res.status(201).json({ caseReference })
        
    }
      catch (error) {
        if(error instanceof ZodError) {
          const fieldErrors : Record<string, string> = {}
          for (const issue of error.issues) {
            const field = String(issue.path[0] ?? "body");
            if(!fieldErrors[field]) {
            fieldErrors[field] = issue.message
            }
          }
       return res.status(400).json({
            message : "Invalid Input. Please Try Again", 
            errors : fieldErrors
        })
        }
        res.status(500).json({
            message : "Something Unexpected Happen. Please Try Again"
        })
      }

});

app.get('/api/readReport/:caseReference', (req, res) =>

    {
        try {
           const recordfound = loadReport(req.params.caseReference);
           if(!recordfound) {
            return res.status(404).json({message: "Record has not been found"})
           }
           res.status(200).json({message: "Record has been found", record: recordfound})
        } catch {
            res.status(500).json({message: "Something unexpected happened. Please Try Again"})
        }

    }
)

app.delete('/api/deleteReport/:caseReference', (req, res) => {
    try {
       const result =  removeReport(req.params.caseReference);
       if(!result) {
            return res.status(404).json({message: "Record has not been deleted"})
        } 
       res.status(200).json({
            message : "Record has been deleted"
        })
    } catch {
        res.status(500).json({message: "Something unexpected happened. Please Try Again"})
    }
})

app.patch('/api/updateReport/:caseReference', (req, res) => {
    try {
        const changes = updateReportSchema.parse(req.body);
        const record = updateReport(req.params.caseReference, changes);
        if(!record) {
            return res.status(404).json({message: "Record has not been updated as it was not initially found"})
        }    
        res.status(200).json({
            message: "Record has been updated",
            recordupdated: record
        })
    } catch (error: any) {
        if(error instanceof ZodError) {
            const fieldErrors : Record<string, string> = {};
            for(const issue of error.issues) {
                const field = String(issue.path[0] ?? "body")
                if(!fieldErrors[field]) {
                    fieldErrors[field] = issue.message
                }
            }
            return res.status(400).json({
                message: "Invalid Input. Please Try Again",
                errors: fieldErrors
            })
        }

        res.status(500).json({
            message: "Something unexpected happened. Please Try Again"
        })
    }
})

const PORT = Number(process.env.PORT ?? 3001);

app.use((req, res) => {
    res.status(404).json({message : `Route ${req.method} ${req.originalUrl} has not been found`})
})

app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
})