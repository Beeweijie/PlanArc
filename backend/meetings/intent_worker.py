"""Offline semantic matching of English planning intents. No client embeddings are saved."""
import json
from pathlib import Path
import sys

EXAMPLES = {
    "Retirement": ["I plan to stop working at sixty five.", "My goal is to retire at age 65."],
    "Travel": ["We want to take more overseas trips each year.", "We plan to travel on holiday in retirement.", "I would love to see the world and visit Europe."],
    "Home improvements": ["We'd like to redo the kitchen or remodel the house.", "I need to set money aside to renovate my home."],
    "Education": ["I want to pay for school fees and tuition.", "Help the grandchildren pay for university."],
    "Health care": ["I expect extra spending on medical treatment and dental bills.", "Budget for health care and support."],
    "Vehicle": ["I want to replace my car.", "I plan to buy a new vehicle."],
    "Family support": ["I want to give my children money each year.", "We want to support our family with regular gifts."],
    "Leisure": ["I want to spend on my favourite hobbies.", "We would like an annual golf club membership."],
    "Mortgage": ["I want to repay the home loan faster.", "I can put extra money towards the mortgage every month."],
    "Investing": ["I want to start regular monthly investments.", "I want to invest every month in shares."],
    "Reserve": ["I need to preserve emergency savings.", "Keep our cash reserve untouched."],
}


def classify(home, lines):
    sys.path.insert(0,str(home/"asr-python"))
    import numpy as np
    from tokenizers import Tokenizer
    import onnxruntime as ort
    folder=home/"intent-model"
    tok=Tokenizer.from_file(str(folder/"tokenizer.json"))
    tok.enable_truncation(max_length=200)
    tok.enable_padding()
    settings=ort.SessionOptions()
    settings.intra_op_num_threads=3
    session=ort.InferenceSession(str(folder/"model_quint8_avx2.onnx"),settings,providers=["CPUExecutionProvider"])
    examples=[(k,t) for k,items in EXAMPLES.items() for t in items]
    def encode(strings):
        batch=tok.encode_batch(strings)
        ids=np.array([b.ids for b in batch],dtype=np.int64)
        mask=np.array([b.attention_mask for b in batch],dtype=np.int64)
        inputs={"input_ids":ids,"attention_mask":mask,"token_type_ids":np.zeros_like(ids)}
        tokens=session.run(None,{i.name:inputs[i.name] for i in session.get_inputs()})[0]
        pooled=(tokens*mask[:,:,None]).sum(1)/np.maximum(mask.sum(1)[:,None],1)
        return pooled/np.maximum(np.linalg.norm(pooled,axis=1,keepdims=True),1e-9)
    reference=encode([t for _,t in examples])
    labels=[]
    for i in range(0,len(lines),24):
        distances=encode(lines[i:i+24])@reference.T
        for row in distances:
            best=int(row.argmax())
            labels.append([examples[best][0],round(float(row[best]),4)])
    return labels


if __name__=="__main__":
    print(json.dumps(classify(Path(sys.argv[1]),json.loads(sys.stdin.buffer.read()))))
