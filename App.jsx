import React, { useEffect, useState } from "react";
import { ethers } from "ethers";

const ESP32_IP = "10.254.44.159";
const TOKEN_ADDRESS = "0x96E917f06E5e6398a88f67B2c2eDb60A35Dc23F1";
const YOUR_OWNER_ADDRESS = "0xe3435408fb6f832fcffc1a5bbd825958fea15349";
const TOKEN_ABI = ["function mint(address to, uint256 amount) public"];
const MINT_AMOUNT = ethers.parseEther("1");

function App() {
  const [account, setAccount] = useState("");
  const [data, setData] = useState({ gas: 0, tmp: 0, hum: 0, auth: false });
  const [minted, setMinted] = useState([]);
  const [provider, setProvider] = useState(null);
  const [contract, setContract] = useState(null);
  const [isPolling, setIsPolling] = useState(false);

  // CONNECT METAMASK + START POLLING
  const connect = async () => {
    if (!window.ethereum) {
      alert("Please install MetaMask!");
      return;
    }

    try {
      // Request account access
      await window.ethereum.request({ method: "eth_requestAccounts" });

      // Switch to Celo Sepolia (already added)
      try {
        await window.ethereum.request({
          method: "wallet_switchEthereumChain",
          params: [{ chainId: "0x2af2cc" }],
        });
      } catch (switchError) {
        if (switchError.code !== 4902) {
          alert("Switch failed: " + switchError.message);
          return;
        }
      }

      const prov = new ethers.BrowserProvider(window.ethereum);
      const signer = await prov.getSigner();
      const addr = await signer.getAddress();

      setProvider(prov);
      setAccount(addr);
      const cont = new ethers.Contract(TOKEN_ADDRESS, TOKEN_ABI, signer);
      setContract(cont);

      alert("Connected: " + addr.slice(0, 8) + "...");
      startPolling(cont, addr);
    } catch (err) {
      alert("Connection failed: " + err.message);
    }
  };

  // AUTHENTICATE ESP32
  const auth = async () => {
    if (!provider) return alert("Connect MetaMask first!");
    try {
      const signer = await provider.getSigner();
      const message = `CNG-Protect-Auth-${Date.now()}`;
      const sig = await signer.signMessage(message);
      await fetch(`http://${ESP32_IP}/auth`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address: account, signature: sig, message }),
      });
      alert("ESP32 Authenticated!");
    } catch (err) {
      alert("Auth failed: " + err.message);
    }
  };

  // POLL ESP32 (inside connect)
  const startPolling = (contract, addr) => {
    if (isPolling) return;
    setIsPolling(true);

    const poll = async () => {
      try {
        const r = await fetch(`http://${ESP32_IP}/data`, { cache: "no-store" });
        if (!r.ok) throw new Error("ESP32 offline");
        const d = await r.json();
        setData(d);

        if ((d.gas >= 40 || d.tmp >= 45) && d.auth && addr === YOUR_OWNER_ADDRESS) {
          const tx = await contract.mint(addr, MINT_AMOUNT);
          const receipt = await tx.wait();
          const short = receipt.transactionHash.slice(0, 10) + "...";
          setMinted((prev) => [...prev, short]);
          alert(`MINTED! Tx: ${receipt.transactionHash}`);
        }
      } catch (err) {
        console.log("Polling... ESP32 may be offline");
      }
    };

    poll();
    const interval = setInterval(poll, 2000);
    return () => clearInterval(interval);
  };

  // Auto-reconnect if account changes
  useEffect(() => {
    if (!window.ethereum) return;

    const handleAccountsChanged = (accounts) => {
      if (accounts.length === 0) {
        setAccount("");
        setContract(null);
        setIsPolling(false);
      } else if (accounts[0] !== account) {
        connect();
      }
    };

    window.ethereum.on("accountsChanged", handleAccountsChanged);
    return () => {
      window.ethereum.removeListener("accountsChanged", handleAccountsChanged);
    };
  }, [account]);

  return (
    <div style={containerStyle}>
      <div style={cardStyle}>
        <h1 style={titleStyle}>CNG Protect – Celo Minting</h1>

        {!account ? (
          <button onClick={connect} style={connectBtn}>Connect MetaMask</button>
        ) : (
          <>
            <p style={walletStyle}>
              <strong>Wallet:</strong> {account.slice(0, 8)}...{account.slice(-6)}
              <button onClick={connect} style={reconnectBtn}>Reconnect</button>
            </p>

            {!data.auth && (
              <button onClick={auth} style={authBtn}>Authenticate ESP32</button>
            )}

            <div style={sensorCard}>
              <h3>Real-Time Sensor Data</h3>
              <div style={gridStyle}>
                <div>
                  <strong>Gas:</strong> {data.gas}%{" "}
                  {data.gas >= 40 && <span style={alertStyle}>MINTING</span>}
                </div>
                <div>
                  <strong>Temp:</strong> {data.tmp}°C{" "}
                  {data.tmp >= 45 && <span style={alertStyle}>MINTING</span>}
                </div>
                <div>
                  <strong>Humidity:</strong> {data.hum}%
                </div>
              </div>
            </div>

            <h3 style={{ marginTop: "20px" }}>Minted Transactions</h3>
            {minted.length === 0 ? (
              <p style={noteStyle}>Trigger gas ≥40% or temp ≥45°C to mint!</p>
            ) : (
              <div>
                {minted.map((h, i) => (
                  <p key={i} style={txStyle}>
                    Tx: <a href={`https://celo-sepolia.blockscout.com/tx/${h.replace('...', '')}`} target="_blank" rel="noopener noreferrer">
                      {h}
                    </a>
                  </p>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// STYLES
const containerStyle = {
  minHeight: "100vh",
  background: "linear-gradient(135deg, #667eea 0%, #764ba2 100%)",
  display: "flex",
  justifyContent: "center",
  alignItems: "center",
  padding: "20px",
  fontFamily: "'Segoe UI', sans-serif",
};

const cardStyle = {
  background: "white",
  padding: "40px",
  borderRadius: "16px",
  boxShadow: "0 10px 30px rgba(0,0,0,0.2)",
  width: "100%",
  maxWidth: "500px",
  textAlign: "center",
};

const titleStyle = { margin: "0 0 20px", color: "#2c3e50", fontSize: "28px" };

const connectBtn = {
  padding: "14px 28px",
  fontSize: "18px",
  background: "#3498db",
  color: "white",
  border: "none",
  borderRadius: "8px",
  cursor: "pointer",
  fontWeight: "bold",
};

const reconnectBtn = {
  marginLeft: "10px",
  padding: "4px 8px",
  fontSize: "12px",
  background: "#95a5a6",
  color: "white",
  border: "none",
  borderRadius: "4px",
  cursor: "pointer",
};

const authBtn = { ...connectBtn, background: "#27ae60", marginTop: "10px" };

const walletStyle = { margin: "15px 0", fontSize: "16px", color: "#2c3e50", display: "flex", alignItems: "center", justifyContent: "center" };

const sensorCard = {
  background: "#f8f9fa",
  padding: "20px",
  borderRadius: "12px",
  marginTop: "20px",
  textAlign: "left",
};

const gridStyle = { display: "grid", gap: "10px", fontSize: "18px" };

const alertStyle = { color: "#e74c3c", fontWeight: "bold" };

const noteStyle = { color: "#95a5a6", fontStyle: "italic" };

const txStyle = { margin: "8px 0", fontFamily: "monospace" };

export default App;
